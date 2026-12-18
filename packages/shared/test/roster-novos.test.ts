// Elenco novo (a partir do Nilo): cada efeito tem teste que falha sem ele (prova de mutacao no PR).
import { beforeAll, describe, expect, it } from 'vitest';
import {
  MAGIC, Match, PIECE_CELLS, STANDARD_KINDS, bestPlacement, initPhysics, PHYSICS, SUPREME, placerCommand, resolveModifiers, rotateCells,
  type CharacterId, type Command, type MatchConfig, type PlacerBot,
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

describe('Lia (BA)', () => {
  const mods = resolveModifiers('lia');

  it('Requisito Bem Escrito: cada pouso conta +50% para a carga', () => {
    const progress = (c: CharacterId | null) => {
      const m = make([c]);
      const s = m.seats[0]!;
      s.charge = 0; // com carga cheia o pouso nao conta
      until(m, () => s.lands >= 1, 60 * S, () => m.push(0, { t: 'hard' }));
      const p = s.chargeProgress / m.mode.chargePerLand;
      m.free();
      return p;
    };
    expect(progress('lia')).toBeCloseTo(mods.chargeMul, 6);
    expect(progress(null)).toBeCloseTo(1, 6);
  });

  it('Mudanca de Requisito (light): a peca da vez troca com a 1a da fila, sem contar peca nova', () => {
    const m = make(['lia']);
    const s = m.seats[0]!;
    const now = s.active!.kind;
    const swap = now === 'T' ? 'L' : 'T';
    s.queue[0] = swap;
    const spawned = s.piecesSpawned;
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'light' });
    expect(s.charge).toBe(0);
    expect(s.active!.kind).toBe(swap);
    expect(s.queue[0]).toBe(now);
    expect(s.piecesSpawned).toBe(spawned);
    m.free();
  });

  it('Requisito Mudou (dark): a peca ativa do alvo gira 90 graus (z)', () => {
    const turn = (cast: boolean) => {
      const m = make(['lia', null]);
      const t = m.seats[1]!;
      m.run(S / 2);
      const piece = t.active!;
      const before = piece.cells.map((c) => [...c]);
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      expect(t.active).toBe(piece);
      const out = { before, after: piece.cells.map((c) => [...c]) };
      m.free();
      return out;
    };
    const key = (cells: number[][]) => cells.map((c) => c.join(',')).sort().join(';');
    const hit = turn(true), calm = turn(false);
    let want = hit.before as unknown as Parameters<typeof rotateCells>[0];
    for (let i = 0; i < SUPREME.lia.darkTurns; i++) want = rotateCells(want, 'z', 1);
    expect(key(hit.after)).toBe(key(want.map((c) => [...c])));
    expect(key(hit.after)).not.toBe(key(hit.before));
    expect(key(calm.after)).toBe(key(calm.before));
  });

  it('So Mais um Detalhe: soft drop 25% mais lento; queda normal igual', () => {
    const fall = (c: CharacterId | null, soft: boolean) => {
      const m = make([c]);
      m.seats[0]!.soft = soft;
      const v = m.fallSpeed(m.seats[0]!);
      m.free();
      return v;
    };
    expect(fall('lia', true) / fall(null, true)).toBeCloseTo(mods.softDropMul, 6);
    expect(fall('lia', false)).toBe(fall(null, false));
  });
});

describe('Rita (suporte)', () => {
  const mods = resolveModifiers('rita');
  const key = (cells: readonly (readonly number[])[]) => cells.map((c) => c.join(',')).sort().join(';');
  /** Espera (ticks) depois de um comando, na vaga 0. */
  const wait = (c: CharacterId | null, cmd: Command) => {
    const m = make([c]);
    send(m, 0, cmd);
    const w = m.seats[0]!.cooldown;
    m.free();
    return w;
  };

  it('Script Pronto: girar espera 40% menos; mover espera igual', () => {
    const rot: Command = { t: 'rotate', axis: 'z', dir: 1 };
    expect(wait('rita', rot)).toBe(Math.round(PHYSICS.inputCooldownTicks * mods.rotateCooldownMul));
    expect(wait(null, rot)).toBe(PHYSICS.inputCooldownTicks);
    expect(moveWait('rita')).toBe(moveWait(null));
  });

  it('Acesso Remoto (light): a peca da vez vai para o melhor encaixe (giro e coluna), com snap', () => {
    const place = (cast: boolean) => {
      const m = make(['rita']);
      const s = m.seats[0]!;
      m.run(S / 2);
      const p = s.active!;
      const plan = bestPlacement(m, s)!;
      // O jogador levou a peca 2 m para longe do encaixe.
      const t = p.body.translation();
      p.body.setTranslation({ x: s.originX + (plan.x > 0 ? -2 : 2), y: t.y, z: t.z }, true);
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
      } else m.step();
      expect(s.active).toBe(p);
      const out = {
        x: p.body.translation().x - s.originX, cells: key(p.cells), planX: plan.x, planCells: key(plan.cells),
        snap: m.snapshot().seats[0]!.bodies.at(-1)!.snap === true,
      };
      m.free();
      return out;
    };
    const hit = place(true), calm = place(false);
    expect(hit.x).toBeCloseTo(hit.planX, 6);
    expect(hit.cells).toBe(hit.planCells);
    expect(hit.snap).toBe(true);
    expect(Math.abs(calm.x - calm.planX)).toBeGreaterThanOrEqual(2);
    expect(calm.snap).toBe(false);
  });

  it('Chamado Transferido (dark): a peca ativa do alvo vai para o hold dele', () => {
    const hold = (cast: boolean) => {
      const m = make(['rita', null]);
      const t = m.seats[1]!;
      m.run(S / 2);
      const piece = t.active!;
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      const out = { kind: piece.kind, held: t.holds[0], same: t.active === piece, spent: t.active!.holdUsed };
      m.free();
      return out;
    };
    const hit = hold(true), calm = hold(false);
    expect(hit.held).toBe(hit.kind);
    expect(hit.same).toBe(false);
    expect(hit.spent).toBe(true);
    expect(calm.held).toBeNull();
    expect(calm.same).toBe(true);
  });

  it('Plantao Lotado: a peca nasce 1 m mais perto da torre', () => {
    const born = (c: CharacterId | null) => {
      const m = make([c]);
      const y = m.seats[0]!.active!.body.translation().y;
      m.free();
      return y;
    };
    expect(mods.spawnLowerMeters).toBeGreaterThan(0);
    expect(born(null) - born('rita')).toBeCloseTo(mods.spawnLowerMeters, 6);
  });
});

describe('Ari (IA)', () => {
  const mods = resolveModifiers('ari');
  const key = (cells: readonly (readonly number[])[]) => cells.map((c) => c.join(',')).sort().join(';');

  it('Autocompletar: a peca nasce no giro do melhor encaixe, na coluna em que nasce', () => {
    let turned = 0;
    for (const seed of [1, 2, 3]) {
      for (const kind of ['T', 'L', 'J', 'S', 'Z'] as const) {
        for (const c of ['ari', null] as const) {
          const m = make([c], { seed });
          const s = m.seats[0]!;
          s.queue[0] = kind;
          // Queda normal ate pousar (sem hard drop: o bloco pousa assentado e a torre nao muda depois).
          const first = s.active;
          until(m, () => s.active !== first);
          const p = s.active!;
          expect(p.kind).toBe(kind);
          expect(p.body.translation().x).toBe(s.originX);
          const born = key(p.cells);
          p.cells = [...PIECE_CELLS[kind]];
          const best = key(bestPlacement(m, s)!.cells);
          if (c === null) expect(born).toBe(key(PIECE_CELLS[kind]));
          else {
            expect(born).toBe(best);
            if (born !== key(PIECE_CELLS[kind])) turned++;
          }
          m.free();
        }
      }
    }
    expect(turned).toBeGreaterThan(0); // o teste morde: ao menos uma peca nasceu girada
  });

  it('Piloto Automatico (light): a peca da vez e a seguinte vao ao melhor encaixe e caem em hard drop; a terceira nao', () => {
    const m = make(['ari']);
    const s = m.seats[0]!;
    m.run(S / 2);
    const first = s.active!;
    const plan = bestPlacement(m, s)!;
    expect(s.hard).toBe(false);
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'light' });
    expect(s.charge).toBe(0);
    expect(s.active).toBe(first);
    expect(s.hard).toBe(true);
    expect(first.body.translation().x - s.originX).toBeCloseTo(plan.x, 6);
    expect(key(first.cells)).toBe(key(plan.cells));
    expect(m.snapshot().seats[0]!.bodies.at(-1)!.snap).toBe(true);
    until(m, () => s.active !== first);
    const second = s.active!;
    expect(s.hard).toBe(true);
    until(m, () => s.active !== second);
    expect(s.hard).toBe(false);
    m.free();
  });

  it('Prompt Injection (dark): esquerda e direita do alvo trocadas por 3 s', () => {
    const dx = (cast: boolean) => {
      const m = make(['ari', null]);
      const t = m.seats[1]!;
      m.run(S / 2);
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      const left = t.fx.get('context-switch') ?? 0;
      until(m, () => t.cooldown === 0);
      const x0 = t.active!.body.translation().x;
      send(m, 1, { t: 'move', dx: 1, dz: 0 });
      const out = { moved: t.active!.body.translation().x - x0, left };
      m.free();
      return out;
    };
    const hit = dx(true), calm = dx(false);
    expect(hit.left).toBe(Math.round(SUPREME.ari.injectionSeconds * S));
    expect(hit.moved).toBeCloseTo(-PHYSICS.gridStep, 6);
    expect(calm.left).toBe(0);
    expect(calm.moved).toBeCloseTo(PHYSICS.gridStep, 6);
  });

  it('Prompt Injection na Brisa logo depois de outra dark: vale a inversao mais longa (3 s), nao os 2 s da reuniao', () => {
    const left = (second: CharacterId) => {
      const m = make(['nilo', second, 'brisa']);
      const t = m.seats[2]!;
      charged(m, 0);
      send(m, 0, { t: 'magic', side: 'dark', target: 2 });
      m.run(5 * S); // dentro da janela de 8 s da Brisa
      charged(m, 1);
      send(m, 1, { t: 'magic', side: 'dark', target: 2 });
      const out = t.fx.get('context-switch') ?? 0;
      m.free();
      return out;
    };
    expect(left('ari')).toBe(Math.round(SUPREME.ari.injectionSeconds * S));
    expect(left('ivo')).toBe(Math.round(resolveModifiers('brisa').contextSwitch!.seconds * S));
  });

  it('Janela de Contexto: sem hold; o comando hold nao troca a peca', () => {
    const a = make(['ari']), b = make([null]);
    expect(mods.holdSlots).toBe(0);
    expect(a.seats[0]!.holds).toHaveLength(0);
    const pa = a.seats[0]!.active, pb = b.seats[0]!.active;
    send(a, 0, { t: 'hold', slot: 0 });
    send(b, 0, { t: 'hold', slot: 0 });
    expect(a.seats[0]!.active).toBe(pa);
    expect(b.seats[0]!.active).not.toBe(pb);
    a.free(); b.free();
  });
});

describe('Vera (administrativo)', () => {
  const mods = resolveModifiers('vera');

  it('Arquivo Organizado: comeca com O no hold e o hold traz o O; sem Vera, hold vazio', () => {
    const a = make(['vera']), b = make([null]);
    expect(mods.startHold).toBe('O');
    expect(a.seats[0]!.holds).toEqual(['O']);
    expect(b.seats[0]!.holds).toEqual([null]);
    const before = a.seats[0]!.active!.kind;
    send(a, 0, { t: 'hold', slot: 0 });
    expect(a.seats[0]!.active!.kind).toBe('O');
    expect(a.seats[0]!.holds).toEqual([before]);
    a.free(); b.free();
  });

  it('Despacho (light): arquiva giro travado, previa falsa, contraste, esquerda/direita trocadas, juros, prazo em dobro, rajada, gelatina, peca forcada e assinatura pendente', () => {
    const dirty = (cast: boolean) => {
      const m = make(['vera']);
      const s = m.seats[0]!;
      m.run(S / 2);
      for (const id of ['rotation-lock', 'fake-preview', 'low-contrast', 'context-switch'] as const) s.fx.set(id, 5 * S);
      s.jellyNext = true;
      s.fastTicks = 5 * S;
      s.slowInputTicks = 5 * S;
      s.gustTicks = 5 * S;
      s.forcedNext = 'MEGA6';
      s.active!.hardLockTicks = 2 * S;
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
      } else m.step();
      const out = { fx: [...s.fx.keys()].sort(), fast: s.fastTicks, slow: s.slowInputTicks, gust: s.gustTicks, jelly: s.jellyNext, forced: s.forcedNext, lock: s.active!.hardLockTicks };
      m.free();
      return out;
    };
    expect(dirty(true)).toEqual({ fx: [], fast: 0, slow: 0, gust: 0, jelly: false, forced: null, lock: 0 });
    expect(dirty(false)).toEqual({ fx: ['context-switch', 'fake-preview', 'low-contrast', 'rotation-lock'], fast: 5 * S - 1, slow: 5 * S - 1, gust: 5 * S - 1, jelly: true, forced: 'MEGA6', lock: 2 * S - 1 });
  });

  it('Falta Assinatura (dark): o alvo nao faz hard drop por 2 s e a queda rapida em curso para', () => {
    const drop = (cast: boolean) => {
      const m = make(['vera', null]);
      const t = m.seats[1]!;
      m.run(S / 2);
      send(m, 1, { t: 'hard' });
      expect(t.hard).toBe(true);
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      const out = { hard: t.hard, lock: t.active!.hardLockTicks, flag: m.snapshot().seats[1]!.effects.some((e) => e.id === 'adr-review') };
      m.free();
      return out;
    };
    expect(drop(true)).toEqual({ hard: false, lock: Math.round(SUPREME.vera.signatureSeconds * S) - 1, flag: true });
    expect(drop(false)).toEqual({ hard: true, lock: 0, flag: false });
  });

  it('Falta Assinatura segura o Piloto Automatico do Ari: a peca vai ao encaixe, o hard drop espera a assinatura', () => {
    const m = make(['vera', 'ari']);
    const t = m.seats[1]!;
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    const p = t.active!;
    const plan = bestPlacement(m, t)!;
    charged(m, 1);
    send(m, 1, { t: 'magic', side: 'light' });
    expect(t.charge).toBe(0);
    expect(t.active).toBe(p);
    expect(p.body.translation().x - t.originX).toBeCloseTo(plan.x, 6);
    expect([t.hard, p.hardQueued]).toEqual([false, true]);
    expect(p.hardLockTicks).toBeGreaterThan(2);
    p.hardLockTicks = 2; // adianta o relogio da assinatura: a peca segue no ar
    m.step();
    expect(t.hard).toBe(false);
    m.step(); // a assinatura saiu: o hard drop pedido pelo piloto solta
    expect(t.active).toBe(p);
    expect(t.hard).toBe(true);
    m.free();
  });

  it('Aguardando Protocolo: nao ve a fila; sem Vera, 1 peca; as pecas seguem chegando', () => {
    const a = make(['vera']), b = make([null]);
    expect(mods.previewCount).toBe(0);
    expect(a.seats[0]!.queue).toHaveLength(0);
    expect(a.snapshot().seats[0]!.queue).toEqual([]);
    expect(b.seats[0]!.queue).toHaveLength(1);
    nextPiece(a, 0);
    expect(a.seats[0]!.active).not.toBeNull();
    expect(a.seats[0]!.queue).toHaveLength(0);
    a.free(); b.free();
  });
});

describe('Félix (financeiro)', () => {
  const mods = resolveModifiers('felix');

  it('Estorno: bloco perdido soma 50% de um pouso a carga; sem Felix, nada', () => {
    const refund = (c: CharacterId | null) => {
      const m = make([c]);
      const s = m.seats[0]!;
      nextPiece(m, 0);
      expect(s.landed).toHaveLength(1);
      s.charge = 0; // com carga cheia o estorno nao conta
      s.chargeProgress = 0;
      const b = s.landed[0]!;
      b.setTranslation({ x: s.originX + 2 * PHYSICS.seatSpacing, y: b.translation().y, z: 0 }, true);
      until(m, () => s.lostBlocks >= 1, S);
      const out = s.chargeProgress / m.mode.chargePerLand;
      m.free();
      return out;
    };
    expect(mods.lostChargeRefund).toBe(0.5);
    expect(refund('felix')).toBeCloseTo(mods.lostChargeRefund, 6);
    expect(refund(null)).toBe(0);
  });

  it('Lastro (light): os blocos pousados passam a pesar o dobro, sem somar ao lancar de novo', () => {
    expect(SUPREME.felix.ballastMul).toBe(2); // o texto diz "o dobro"
    const weigh = (casts: number) => {
      const m = make(['felix']);
      const s = m.seats[0]!;
      nextPiece(m, 0);
      until(m, () => s.lockedTicks === 0); // a trava de nascer do Felix passa
      const before = s.landed[0]!.mass();
      for (let i = 0; i < casts; i++) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
      }
      m.step();
      const out = s.landed[0]!.mass() / before;
      m.free();
      return out;
    };
    expect(weigh(1)).toBeCloseTo(SUPREME.felix.ballastMul, 6);
    expect(weigh(2)).toBeCloseTo(SUPREME.felix.ballastMul, 6);
    expect(weigh(0)).toBeCloseTo(1, 6);
  });

  it('Corte de Verba (dark): o alvo perde a carga guardada e o que ja juntou', () => {
    const cut = (cast: boolean) => {
      const m = make(['felix', null]);
      const t = m.seats[1]!;
      until(m, () => m.seats[0]!.lockedTicks === 0); // a trava de nascer do Felix passa
      t.charge = 1;
      t.chargeProgress = 3;
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      const out = { charge: t.charge, progress: t.chargeProgress };
      m.free();
      return out;
    };
    expect(cut(true)).toEqual({ charge: 0, progress: 0 });
    expect(cut(false)).toEqual({ charge: 1, progress: 3 });
  });

  it('Dupla Conferencia: toda peca nova nasce com os comandos travados por 0,2 s; sem Felix, nao', () => {
    const a = make(['felix']), b = make([null]);
    const lock = Math.round(mods.spawnLockSeconds * S);
    expect(a.seats[0]!.lockedTicks).toBe(lock);
    expect(b.seats[0]!.lockedTicks).toBe(0);
    const x = (m: Match) => m.seats[0]!.active!.body.translation().x;
    const xa = x(a), xb = x(b);
    send(a, 0, { t: 'move', dx: 1, dz: 0 });
    send(b, 0, { t: 'move', dx: 1, dz: 0 });
    expect(x(a)).toBe(xa);
    expect(x(b)).toBeCloseTo(xb + PHYSICS.gridStep, 6);
    nextPiece(a, 0);
    expect(a.seats[0]!.lockedTicks).toBe(lock);
    a.free(); b.free();
  });
});

describe('Gilda (contabil)', () => {
  const mods = resolveModifiers('gilda');

  it('Provisao para Contingencias: no 12o pouso ganha 1 escudo e guarda no maximo 1; sem Gilda, nada', () => {
    const prov = mods.shieldEvery!;
    const after = (c: CharacterId | null, lands: number, shields = 0) => {
      const m = make([c]);
      const s = m.seats[0]!;
      s.lands = lands;
      s.shields = shields;
      nextPiece(m, 0);
      const out = { lands: s.lands, shields: s.shields };
      m.free();
      return out;
    };
    expect(prov).toEqual({ every: 12, max: 1 });
    expect(after('gilda', prov.every - 1)).toEqual({ lands: prov.every, shields: 1 });
    expect(after('gilda', prov.every - 2)).toEqual({ lands: prov.every - 1, shields: 0 });
    expect(after('gilda', 2 * prov.every - 1, prov.max)).toEqual({ lands: 2 * prov.every, shields: prov.max });
    expect(after(null, prov.every - 1)).toEqual({ lands: prov.every, shields: 0 });
  });

  it('Fechamento do Balanco (light): todo bloco pousado para na hora', () => {
    const slide = (cast: boolean) => {
      const m = make(['gilda']);
      const s = m.seats[0]!;
      nextPiece(m, 0);
      const b = s.landed[0]!;
      b.setLinvel({ x: 3, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 2 }, true);
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
      } else m.step();
      const out = { v: Math.abs(b.linvel().x), w: Math.abs(b.angvel().z) };
      m.free();
      return out;
    };
    const calm = slide(true), moving = slide(false);
    expect(calm.v).toBeLessThan(0.1);
    expect(calm.w).toBeLessThan(0.1);
    expect(moving.v).toBeGreaterThan(2);
  });

  it('Baixa Contabil (dark): o bloco mais alto do alvo sai, sem contar como perdido nem custar vida', () => {
    const writeOff = (cast: boolean) => {
      const m = make(['gilda', null]);
      const t = m.seats[1]!;
      nextPiece(m, 1);
      nextPiece(m, 1);
      const tops = t.landed.map((b) => Math.max(...m.cellCenters(b).map((c) => c.y)));
      const top = t.landed[tops.indexOf(Math.max(...tops))]!;
      const before = { n: t.landed.length, lost: t.lostBlocks, lives: t.lives };
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      const out = { n: t.landed.length - before.n, lost: t.lostBlocks - before.lost, lives: t.lives - before.lives, gone: !t.landed.includes(top) };
      m.free();
      return out;
    };
    expect(writeOff(true)).toEqual({ n: -1, lost: 0, lives: 0, gone: true });
    expect(writeOff(false)).toEqual({ n: 0, lost: 0, lives: 0, gone: false });
  });

  it('Partida Dobrada: mover espera 25% mais; girar espera igual', () => {
    expect(moveWait('gilda')).toBe(Math.round(PHYSICS.inputCooldownTicks * mods.moveCooldownMul));
    expect(moveWait(null)).toBe(PHYSICS.inputCooldownTicks);
    const a = make(['gilda']), b = make([null]);
    expect(a.cooldownTicks(a.seats[0]!, true)).toBe(b.cooldownTicks(b.seats[0]!, true));
    a.free(); b.free();
  });
});

describe('Pedro (contas a pagar)', () => {
  const mods = resolveModifiers('pedro');

  it('Pagamento Antecipado: soft drop 50% mais rapido; queda normal igual', () => {
    const fall = (c: CharacterId | null, soft: boolean) => {
      const m = make([c]);
      m.seats[0]!.soft = soft;
      const v = m.fallSpeed(m.seats[0]!);
      m.free();
      return v;
    };
    expect(fall('pedro', true) / fall(null, true)).toBeCloseTo(mods.softDropMul, 6);
    expect(fall('pedro', false)).toBe(fall(null, false));
  });

  it('Prorrogacao (light): a peca da vez e as 2 seguintes caem 40% mais devagar; a quarta nao', () => {
    const m = make(['pedro']);
    const s = m.seats[0]!;
    const base = m.fallSpeed(s);
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'light' });
    expect(s.charge).toBe(0);
    const ratios = [m.fallSpeed(s) / base];
    for (let i = 0; i <= SUPREME.pedro.slowNext; i++) {
      nextPiece(m, 0);
      ratios.push(m.fallSpeed(s) / base);
    }
    const want = [...Array.from({ length: SUPREME.pedro.slowNext + 1 }, () => SUPREME.pedro.slowMul), 1];
    ratios.forEach((r, i) => expect(r, `peca ${i + 1}`).toBeCloseTo(want[i]!, 6));
    m.free();
  });

  it('Juros de Mora (dark): a peca do alvo cai 50% mais rapido por 4 s, depois volta', () => {
    const m = make(['pedro', null]);
    const t = m.seats[1]!;
    const base = m.fallSpeed(t);
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(m.fallSpeed(t) / base).toBeCloseTo(SUPREME.pedro.fastMul, 6);
    m.run(Math.round(SUPREME.pedro.fastSeconds * S) - 2);
    expect(m.fallSpeed(t) / base).toBeCloseTo(SUPREME.pedro.fastMul, 6);
    m.run(2);
    expect(m.fallSpeed(t)).toBe(base);
    m.free();
  });

  it('Fluxo de Aprovacao: cada pouso conta 20% menos para a carga', () => {
    const progress = (c: CharacterId | null) => {
      const m = make([c]);
      const s = m.seats[0]!;
      s.charge = 0; // com carga cheia o pouso nao conta
      until(m, () => s.lands >= 1, 60 * S, () => m.push(0, { t: 'hard' }));
      const p = s.chargeProgress / m.mode.chargePerLand;
      m.free();
      return p;
    };
    expect(progress('pedro')).toBeCloseTo(mods.chargeMul, 6);
    expect(progress(null)).toBeCloseTo(1, 6);
  });

  it('Fluxo de Aprovacao no 3D (1 por pouso): o 10o pouso enche a carga, sem pedir um 11o', () => {
    const m = make(['pedro'], { mode: 'RACE', difficulty: 'STAFF', episode: 1 });
    const s = m.seats[0]!;
    const per = m.mode.chargePerLand * mods.chargeMul;
    expect(per).toBe(0.8);
    expect(Math.ceil(MAGIC.piecesPerCharge / per)).toBe(10);
    s.charge = 0;
    s.chargeProgress = 0;
    for (let i = 0; i < 9; i++) s.chargeProgress += per; // os 9 primeiros pousos, na ordem de soma da sim
    until(m, () => s.lands >= 1, 60 * S, () => m.push(0, { t: 'hard' }));
    expect([s.charge, s.chargeProgress]).toEqual([1, 0]);
    m.free();
  });
});

describe('Olga (juridico)', () => {
  const mods = resolveModifiers('olga');

  it('Recurso: magia dark com prazo dura 50% menos na Olga (juros, giro travado, congelamento); sem Olga, o prazo cheio', () => {
    const hit = (from: CharacterId, target: CharacterId | null) => {
      const m = make([from, target]);
      const t = m.seats[1]!;
      charged(m, 0);
      send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      const out = { fast: t.fastTicks, lock: t.fx.get('rotation-lock') ?? 0, frozen: t.lockedTicks };
      m.free();
      return out;
    };
    for (const k of [mods.darkDurationMul, 1]) {
      const target = k === 1 ? null : 'olga';
      // O alvo desconta 1 tick dos juros e do congelamento no mesmo step; o giro travado so no proximo.
      expect(hit('pedro', target).fast).toBe(Math.round(SUPREME.pedro.fastSeconds * k * S) - 1);
      expect(hit('brisa', target).lock).toBe(Math.round(SUPREME.brisa.rotationLockSeconds * k * S));
      expect(hit('bento', target).frozen).toBe(Math.round(SUPREME.bento.freezeSeconds * k * S) - 1);
    }
  });

  it('Reconvencao (light): a proxima magia dark recebida volta para quem lancou, uma vez so', () => {
    const m = make(['pedro', 'olga']);
    const [a, o] = [m.seats[0]!, m.seats[1]!];
    charged(m, 1);
    send(m, 1, { t: 'magic', side: 'light' });
    expect(o.charge).toBe(0);
    m.snapshot();
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(a.fastTicks).toBeGreaterThan(0);
    expect(o.fastTicks).toBe(0);
    expect(m.snapshot().events.filter((e) => e.type === 'hit').map((e) => [e.from, e.to])).toEqual([[0, 0]]);
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(o.fastTicks).toBeGreaterThan(0);
    m.free();
  });

  it('Reconvencao: o escudo de quem lancou ainda anula a magia devolvida', () => {
    const m = make(['dimas', 'olga']);
    const d = m.seats[0]!;
    charged(m, 1);
    send(m, 1, { t: 'magic', side: 'light' });
    m.snapshot();
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(d.shields).toBe(0);
    expect(d.fx.has('status-modal')).toBe(false);
    expect(m.seats[1]!.fx.has('status-modal')).toBe(false);
    expect(m.snapshot().events.filter((e) => e.type === 'blocked').map((e) => [e.from, e.to])).toEqual([[0, 0]]);
    m.free();
  });

  it('Reconvencao: o corte de verba do Felix devolvido nao deixa a carga dele negativa', () => {
    const m = make(['felix', 'olga']);
    const f = m.seats[0]!;
    until(m, () => f.lockedTicks === 0); // a trava de nascer do Felix passa
    charged(m, 1);
    send(m, 1, { t: 'magic', side: 'light' });
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(f.casts).toBe(1);
    expect(f.charge).toBe(0);
    m.free();
  });

  it('Prazo em Dobro (dark): mover e girar do alvo esperam o dobro por 4 s; depois volta', () => {
    expect(SUPREME.olga.slowInputMul).toBe(2); // o texto diz "o dobro"
    const m = make(['olga', null]);
    const t = m.seats[1]!;
    const slow = PHYSICS.inputCooldownTicks * SUPREME.olga.slowInputMul;
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    send(m, 1, { t: 'move', dx: 1, dz: 0 });
    expect(t.cooldown).toBe(slow);
    until(m, () => t.cooldown === 0);
    send(m, 1, { t: 'rotate', axis: 'z', dir: 1 });
    expect(t.cooldown).toBe(slow);
    m.run(t.slowInputTicks - 1);
    expect(m.cooldownTicks(t)).toBe(slow);
    m.step();
    expect(m.cooldownTicks(t)).toBe(PHYSICS.inputCooldownTicks);
    expect(m.cooldownTicks(m.seats[0]!)).toBe(PHYSICS.inputCooldownTicks);
    m.free();
  });

  it('Parecer Previo: a recarga da magia leva 50% mais tempo', () => {
    const recharge = (c: CharacterId) => {
      const m = make([c, null]);
      charged(m, 0);
      send(m, 0, { t: 'magic', side: 'light' });
      const out = m.seats[0]!.magicCooldown;
      m.free();
      return out;
    };
    expect(recharge('hugo')).toBeGreaterThan(0);
    expect(recharge('olga')).toBe(Math.round(recharge('hugo') * mods.magicCooldownMul));
  });
});

describe('Mara (RH)', () => {
  const mods = resolveModifiers('mara');

  it('Pesquisa de Clima: o vento empurra a torre dela 60% menos; sem Mara, o vento cheio', () => {
    const wind = (c: CharacterId | null) => {
      const m = make([c], { episode: 1 });
      nextPiece(m, 0);
      const f = m.seats[0]!.landed[0]!.userForce().x;
      m.free();
      return f;
    };
    expect(wind(null)).toBeGreaterThan(0);
    expect(wind('mara')).toBeCloseTo(wind(null) * mods.windMul, 5);
  });

  it('Recrutamento (light): a proxima peca e a padrao que melhor encaixa na torre, sem gastar a fila; sem a magia, a da fila', () => {
    const next = (cast: boolean) => {
      const m = make(['mara']);
      const s = m.seats[0]!;
      nextPiece(m, 0);
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
      } else m.step();
      // A fila traz a peca que pior encaixa: sem a magia, e ela que nasce.
      const fit = STANDARD_KINDS.map((k) => bestPlacement(m, s, PIECE_CELLS[k])!.score);
      const worst = STANDARD_KINDS[fit.indexOf(Math.max(...fit))]!;
      s.queue[0] = worst;
      send(m, 0, { t: 'hold', slot: 0 }); // a peca da vez vai para o hold e a proxima nasce
      const out = { kind: s.active!.kind, worst, queue: s.queue[0], mine: fit[STANDARD_KINDS.indexOf(s.active!.kind)], min: Math.min(...fit) };
      m.free();
      return out;
    };
    const a = next(true), b = next(false);
    expect(b.kind).toBe(b.worst);
    expect(a.kind).not.toBe(a.worst);
    expect(a.mine).toBeCloseTo(a.min, 6);
    expect(a.queue).toBe(a.worst); // a peca da fila so vem depois
  });

  it('Clima Tenso (dark): rajada de vento na torre do alvo por 3 s (na Mara, 60% menos), tambem no bloco que pousa durante; depois so o vento', () => {
    for (const target of [null, 'mara'] as const) {
      const m = make(['mara', target]);
      const t = m.seats[1]!;
      nextPiece(m, 1);
      const b = t.landed[0]!;
      expect(b.userForce().x).toBeCloseTo(0, 9); // episodio 2: sem vento
      charged(m, 0);
      send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      const perCell = SUPREME.mara.gustForce * (target ? mods.windMul : 1);
      expect(b.userForce().x).toBeCloseTo(perCell * m.cellCenters(b).length, 5);
      expect(t.gustTicks).toBe(Math.round(SUPREME.mara.gustSeconds * S) - 1);
      nextPiece(m, 1);
      const c = t.landed.at(-1)!;
      expect(c).not.toBe(b);
      expect(c.userForce().x).toBeCloseTo(perCell * m.cellCenters(c).length, 5);
      m.run(t.gustTicks);
      expect(t.gustTicks).toBe(0);
      for (const x of t.landed) expect(x.userForce().x).toBeCloseTo(0, 9);
      m.free();
    }
  });

  it('Clima Tenso: a rajada acaba mesmo se o alvo sai da partida (AFK) durante ela', () => {
    const m = make(['mara', null, null]);
    const t = m.seats[1]!;
    nextPiece(m, 1);
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(t.landed[0]!.userForce().x).toBeGreaterThan(0);
    m.forfeit(1);
    m.run(Math.round(SUPREME.mara.gustSeconds * S));
    expect(t.gustTicks).toBe(0);
    for (const x of t.landed) expect(x.userForce().x).toBeCloseTo(0, 9); // episodio 2: sem vento depois da rajada
    m.free();
  });

  it('Dinamica de Grupo: cada peca nasce girada 1/4 de volta (z) a mais que a anterior; sem Mara, no giro da tabela', () => {
    for (const c of ['mara', null] as const) {
      const m = make([c]);
      const s = m.seats[0]!;
      for (let n = 1; n <= 5; n++) {
        const p = s.active!;
        expect(s.piecesSpawned).toBe(n);
        let want = [...PIECE_CELLS[p.kind]];
        for (let i = 0; i < (c ? n % 4 : 0); i++) want = rotateCells(want, 'z', 1);
        expect(p.cells.map(String).sort(), `${c} peca ${n}`).toEqual(want.map(String).sort());
        nextPiece(m, 0);
      }
      m.free();
    }
  });
});

describe('Raul (comercial)', () => {
  const mods = resolveModifiers('raul');

  it('Comissao: magia dark que acerta o rival ja adianta 1 pouso da proxima carga; anulada, devolvida ou sem Raul, nada', () => {
    const after = (from: CharacterId, target: CharacterId | null) => {
      const m = make([from, target]);
      if (target === 'olga') {
        charged(m, 1);
        send(m, 1, { t: 'magic', side: 'light' }); // reconvencao armada: a magia volta para quem lancou
      }
      charged(m, 0);
      send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      const out = { progress: m.seats[0]!.chargeProgress, land: m.mode.chargePerLand };
      m.free();
      return out;
    };
    const hit = after('raul', null);
    expect(hit.progress).toBeGreaterThan(0);
    expect(hit.progress).toBe(hit.land * mods.hitCommission);
    expect(after('pedro', null).progress).toBe(0);
    expect(after('raul', 'dimas').progress).toBe(0); // o escudo anulou
    expect(after('raul', 'olga').progress).toBe(0); // voltou para ele
  });

  it('Desconto (light): a peca da vez perde 1 cubo sem partir (no Z sai o de cima que nao solta o resto) e a arena recebe a forma nova', () => {
    const m = make(['raul']);
    const s = m.seats[0]!;
    s.active!.cells = [...PIECE_CELLS.Z];
    m.shapes();
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'light' });
    expect(s.charge).toBe(0);
    expect(s.active!.cells.map(String).sort()).toEqual(['0,0,0', '0,1,0', '1,0,0']);
    expect(m.shapes().map((x) => x.cells.length)).toEqual([PIECE_CELLS.Z.length - SUPREME.raul.discountCells]);
    m.free();
  });

  it('Venda Casada (dark): a peca ativa do alvo ganha 1 cubo colado, no mesmo lugar, e pousa com ele', () => {
    const m = make(['raul', null]);
    const t = m.seats[1]!;
    const before = t.active!.cells.map(String);
    const x = t.active!.body.translation().x;
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    const cells = t.active!.cells;
    const [added, ...more] = cells.filter((c) => !before.includes(String(c)));
    expect(cells).toHaveLength(before.length + SUPREME.raul.bundleCells);
    expect(more).toEqual([]);
    expect(cells.some((c) => Math.abs(c[0] - added![0]) + Math.abs(c[1] - added![1]) + Math.abs(c[2] - added![2]) === 1)).toBe(true);
    expect(t.active!.body.translation().x).toBe(x);
    nextPiece(m, 1);
    expect(m.cellCenters(t.landed.at(-1)!)).toHaveLength(cells.length);
    m.free();
  });

  it('Venda Casada no Tavio: a sombra do Copiloto passa a ter o cubo colado', () => {
    const m = make(['raul', 'tavio']);
    const t = m.seats[1]!;
    const before = m.snapshot().seats[1]!.placementHint!;
    expect(before.cells).toHaveLength(t.active!.cells.length);
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(t.active!.cells).toHaveLength(before.cells.length + SUPREME.raul.bundleCells);
    const plan = bestPlacement(m, t)!;
    expect(m.snapshot().seats[1]!.placementHint).toStrictEqual({ x: plan.x, y: plan.y, z: plan.z, cells: plan.cells });
    m.free();
  });

  it('Venda Casada num bot: o plano de encaixe refaz para a forma nova, sem reiniciar o ritmo da peca', () => {
    const m = make(['raul', null]);
    const t = m.seats[1]!;
    const bot: PlacerBot = { matchIndex: 1, paceTicks: 90 };
    placerCommand(m, bot);
    const born = bot.bornTick;
    const old = bot.plan!.cells.length;
    expect(old).toBe(t.active!.cells.length);
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'dark', target: 1 });
    expect(t.active!.cells).toHaveLength(old + SUPREME.raul.bundleCells);
    placerCommand(m, bot);
    expect(bot.plan!.cells).toHaveLength(t.active!.cells.length); // sem refazer: o plano ainda tem a forma velha
    expect(bot.plan).toStrictEqual(bestPlacement(m, t));
    expect(bot.bornTick).toBe(born);
    m.free();
  });

  it('Prospeccao Ativa: cada peca nasce 1 m fora do centro, um lado de cada vez; sem Raul, no centro', () => {
    for (const c of ['raul', null] as const) {
      const m = make([c]);
      const s = m.seats[0]!;
      for (let n = 1; n <= 4; n++) {
        expect(s.piecesSpawned).toBe(n);
        const off = c ? mods.spawnOffset * (n % 2 === 0 ? 1 : -1) : 0;
        expect(s.active!.body.translation().x - s.originX, `${c} peca ${n}`).toBe(off);
        nextPiece(m, 0);
      }
      m.free();
    }
  });
});

describe('Caio (representante)', () => {
  const mods = resolveModifiers('caio');

  it('Pe na Estrada: mover espera 35% menos', () => {
    expect(moveWait('caio')).toBe(Math.round(PHYSICS.inputCooldownTicks * mods.moveCooldownMul));
    expect(moveWait('caio')).toBeLessThan(moveWait(null));
  });

  it('Mala de Amostras: girar espera 30% mais', () => {
    const m = make(['caio', null]);
    for (const i of [0, 1]) m.push(i, { t: 'rotate', axis: 'z', dir: 1 });
    m.step();
    expect(m.seats[0]!.cooldown).toBe(Math.round(PHYSICS.inputCooldownTicks * mods.rotateCooldownMul));
    expect(m.seats[1]!.cooldown).toBe(PHYSICS.inputCooldownTicks);
    m.free();
  });

  it('Atalho (light): a peca da vez desce ate 1 m acima do topo da torre, com snap, e segue caindo; sem a magia, segue no alto', () => {
    const jump = (cast: boolean) => {
      const m = make(['caio']);
      const s = m.seats[0]!;
      nextPiece(m, 0);
      m.snapshot();
      const top = Math.max(...s.landed.flatMap((b) => m.cellCenters(b).map((c) => c.y + 0.5)));
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
      } else m.step();
      const p = s.active!;
      const out = {
        gap: p.body.translation().y + Math.min(...p.cells.map((c) => c[1])) - 0.5 - top,
        fell: m.fallSpeed(s) * PHYSICS.dt,
        snap: m.snapshot().seats[0]!.bodies.at(-1)!.snap === true,
      };
      m.free();
      return out;
    };
    const a = jump(true), b = jump(false);
    expect(a.gap).toBeCloseTo(SUPREME.caio.shortcutMeters - a.fell, 4);
    expect(a.snap).toBe(true);
    expect(b.gap).toBeGreaterThan(SUPREME.caio.shortcutMeters + 2);
    expect(b.snap).toBe(false);
  });

  it('Estrada Esburacada (dark): todo bloco pousado do alvo leva um solavanco para cima', () => {
    const hop = (cast: boolean) => {
      const m = make(['caio', null]);
      const t = m.seats[1]!;
      nextPiece(m, 1);
      nextPiece(m, 1);
      m.run(S); // a torre assenta
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      const out = t.landed.map((b) => b.linvel().y);
      m.free();
      return out;
    };
    const hit = hop(true), calm = hop(false);
    expect(hit).toHaveLength(2);
    hit.forEach((v, i) => expect(v - calm[i]!).toBeCloseTo(SUPREME.caio.bumpSpeed + PHYSICS.gravity * PHYSICS.dt, 1));
  });
});

describe('Forma nova com a queda do tick ja marcada', () => {
  // O step processa as vagas em ordem e so no fim roda o world.step: a vaga do alvo ja marcou a queda do tick
  // quando a magia de uma vaga seguinte muda a forma. A forma nova tem de caber no destino; as duas ordens de vaga.
  const after = (caster: 'lia' | 'raul', targetFirst: boolean, kind: 'I' | 'O', x: number, y: number) => {
    const m = make(targetFirst ? [null, caster] : [caster, null]);
    const ti = targetFirst ? 0 : 1;
    const t = m.seats[ti]!;
    t.forcedNext = kind;
    send(m, ti, { t: 'hold', slot: 0 });
    const p = t.active!;
    const before = p.cells.length;
    p.body.setTranslation({ x: t.originX + x, y, z: 0 }, true);
    charged(m, 1 - ti);
    m.push(ti, { t: 'hard' });
    m.push(1 - ti, { t: 'magic', side: 'dark', target: ti });
    m.step();
    const c = m.cellCenters(p.body);
    const xs = c.map((v) => v.x);
    const out = { kind: p.kind, added: c.length - before, width: Math.max(...xs) - Math.min(...xs), bottom: Math.min(...c.map((v) => v.y)) - 0.5 };
    m.free();
    return out;
  };

  it('Requisito Mudou: o I deitado em hard drop (y 1,5) fica em pe sem entrar no pedestal', () => {
    for (const first of [true, false]) {
      const r = after('lia', first, 'I', 0, 1.5);
      expect(r.kind).toBe('I');
      expect(r.width, `alvo antes: ${first}`).toBeLessThan(0.1); // girou: o I ficou em pe
      expect(r.bottom, `alvo antes: ${first}`).toBeGreaterThan(-0.01); // sem a revalidacao: -0,25
    }
  });

  it('Venda Casada: o cubo colado sobre a beira do pedestal nao entra nele', () => {
    for (const first of [true, false]) {
      const r = after('raul', first, 'O', 2.5, 0.5);
      expect(r.added, `alvo antes: ${first}`).toBe(SUPREME.raul.bundleCells);
      expect(r.bottom, `alvo antes: ${first}`).toBeGreaterThan(-0.01);
    }
  });
});

describe('Pecas nascidas no snapshot (perda de blocos do playtest)', () => {
  it('Hold, Mudanca de Requisito e Chamado Transferido trocam o corpo sem contar peca nova', () => {
    const m = make(['lia', 'rita']);
    const s = m.seats[0]!;
    const ids = new Set<number>(); // o que o playtest contava: ids de corpo vistos
    const look = () => { for (const b of m.snapshot().seats[0]!.bodies) ids.add(b.id); };
    look();
    send(m, 0, { t: 'hold', slot: 0 });
    look();
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'light' }); // Mudanca de Requisito: troca com a 1a da fila
    look();
    charged(m, 1);
    send(m, 1, { t: 'magic', side: 'dark', target: 0 }); // Chamado Transferido: troca com o hold
    look();
    nextPiece(m, 0); // a unica peca nova de verdade
    look();
    const snap = m.snapshot().seats[0]!;
    expect(snap.piecesSpawned).toBe(2);
    expect(snap.piecesSpawned).toBe(s.piecesSpawned);
    expect(ids.size).toBe(5); // 3 trocas contadas como peca: a perda saia menor que a real
    m.free();
  });
});

describe('Giro travado (Daily Surpresa da Brisa) no encaixe automatico', () => {
  const key = (cells: readonly (readonly number[])[]) => cells.map((c) => c.join(',')).sort().join(';');
  /** Gira a peca da vez para fora do melhor giro, trava o giro se `locked` e lanca a light de `who` (a peca vai ao encaixe). */
  const turn = (who: 'rita' | 'ari', locked: boolean) => {
    const m = make([who, 'brisa']);
    const s = m.seats[0]!;
    if (who === 'rita') { s.forcedNext = 'I'; send(m, 0, { t: 'hold', slot: 0 }); } // I: deitado e o melhor encaixe livre
    const p = s.active!;
    send(m, 0, { t: 'rotate', axis: 'z', dir: 1 }); // o Ari nasce no melhor giro (Autocompletar): sai dele
    const before = key(p.cells);
    if (locked) {
      charged(m, 1);
      send(m, 1, { t: 'magic', side: 'dark', target: 0 });
    }
    expect(s.fx.has('rotation-lock')).toBe(locked);
    const want = bestPlacement(m, s, p.cells, locked ? [] : m.difficulty.rotationAxes)!;
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'light' });
    const out = { same: s.active === p, before, after: key(p.cells), want: key(want.cells), x: p.body.translation().x - s.originX, wantX: want.x };
    m.free();
    return out;
  };

  it('Acesso Remoto (Rita) e Piloto Automatico (Ari) com o giro travado: so a coluna muda, a peca fica no giro', () => {
    for (const who of ['rita', 'ari'] as const) {
      const free = turn(who, false), locked = turn(who, true);
      expect(free.after, `${who} sem trava: gira para o melhor encaixe`).not.toBe(free.before); // o teste morde
      expect(free.after).toBe(free.want);
      expect(locked.same).toBe(true);
      expect(locked.after, `${who} com o giro travado`).toBe(locked.before);
      expect(locked.x, `${who}: coluna do melhor encaixe no giro em que esta`).toBeCloseTo(locked.wantX, 6);
    }
  });
});
