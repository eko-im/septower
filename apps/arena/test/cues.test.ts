// CueTracker: a peca forcada por supremo (sim.ts forcedNext) vence a acoplada do Otto e nao leva o selo.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics, Match, PHYSICS, SNAPSHOT_EVERY_TICKS, type Command } from '@septower/shared';
import type { BodySnapshot, CharacterId, GameEvent, MatchSnapshot, PieceKind, SeatSnapshot } from '@septower/shared/view';
import { CueTracker } from '../src/cues.js';
import type { DifficultyId, ModeId } from '../src/shared.js';
import { FIXTURE } from '../src/demo.js';
import { react, type JuiceSink } from '../src/juice.js';

const { bodies: _b, ...seat0 } = FIXTURE.seats[0]!;
const body = (id: number, kind: PieceKind = 'O'): BodySnapshot => ({ id, kind, pos: { x: 0, y: id, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 } });
const seat = (index: number, bodies: BodySnapshot[]): SeatSnapshot =>
  ({ ...seat0, index, character: index === 0 ? 'otto' : 'dorval', effects: [], bodies });
const snap = (tick: number, mine: BodySnapshot[], events: GameEvent[] = []): MatchSnapshot =>
  ({ tick, winner: null, seats: [seat(0, mine), seat(1, [body(90)])], events });

describe('CueTracker: acoplada do Otto', () => {
  it('MEGA6 do Pivot (Dorval dark) nao e a acoplada; a proxima MEGA6 sem supremo e', () => {
    const t = new CueTracker();
    t.push(snap(1, [body(1)]), 0);
    t.push(snap(2, [body(1)], [{ tick: 2, type: 'hit', from: 1, to: 0, side: 'dark', character: 'dorval' }]), 33);
    t.push(snap(3, [body(1), body(2, 'MEGA6')]), 66);
    expect(t.texts(0, 66)).not.toContain('Acoplada: MEGA6');
    t.push(snap(4, [body(1), body(2, 'MEGA6'), body(3, 'MEGA6')]), 99);
    expect(t.texts(0, 99)).toContain('Acoplada: MEGA6');
  });

  it('arena que entra com a ponte de pe (snapshot sem cast) acha a ponte pelo efeito e ve a acoplada', () => {
    const t = new CueTracker();
    const mine = [body(1), body(2, 'MEGA6'), body(3, 'I')];
    const s = snap(1, mine);
    s.seats[0] = { ...s.seats[0]!, effects: [{ id: 'bridge', ticksLeft: 600 }] };
    t.push(s, 0);
    expect(t.texts(0, 0)).toContain('Acoplada: MEGA6');
  });
});

describe('CueTracker: solda da Brisa', () => {
  const brisa = (index: number, bodies: BodySnapshot[]): SeatSnapshot => ({ ...seat(index, bodies), character: 'brisa' });
  it('peca que pousa depois do cast (mesmo snapshot) fica fora da solda', () => {
    const t = new CueTracker();
    // No cast: pousados 1,2,3 e ativa 4. Antes do broadcast a 4 pousa e nasce a 5.
    const events: GameEvent[] = [
      { tick: 10, type: 'cast', from: 0, side: 'light', character: 'brisa' },
      { tick: 11, type: 'land', from: 0 },
    ];
    t.push({ tick: 12, winner: null, seats: [brisa(0, [1, 2, 3, 4, 5].map((i) => body(i))), seat(1, [body(90)])], events }, 0);
    expect([...t.welded].sort()).toEqual([1, 2, 3]);
  });
});

describe('CueTracker: brilho de teleporte', () => {
  it('flashing() apaga os vencidos sem novo snapshot e pede um ultimo quadro', () => {
    const t = new CueTracker();
    t.push(snap(1, [{ ...body(1), snap: true }]), 0);
    expect(t.flashing(100)).toBe(true);
    expect(t.flashing(10_000)).toBe(true); // venceu agora: 1 quadro para apagar
    expect(t.flashing(10_033)).toBe(false); // fim da partida: sem refazer instancias a cada quadro
  });
});

// Regras que desligam um supremo ou mudam um modificador (rules.ts): o texto da arena segue a partida, como o sim.
describe('CueTracker: texto segue as regras da sala', () => {
  type Who = SeatSnapshot['character'];
  const at = (index: number, who: Who, bodies: BodySnapshot[] = [body(100 + index)]): SeatSnapshot => ({ ...seat0, index, character: who, effects: [], bodies });
  /** n vagas: vaga 0 = `a`, vaga 1 = `b`, o resto dorval. */
  const room = (tick: number, n: number, a: Who, b: Who, events: GameEvent[], mine?: BodySnapshot[]): MatchSnapshot =>
    ({ tick, winner: null, seats: Array.from({ length: n }, (_, i) => at(i, i === 0 ? a : i === 1 ? b : 'dorval', i === 0 ? mine : undefined)), events });
  const pull: GameEvent = { tick: 1, type: 'hit', from: 0, to: 1, side: 'dark', character: 'jonas' };
  const shield: GameEvent = { tick: 1, type: 'cast', from: 0, side: 'light', character: 'yara' };
  const swarm: GameEvent = { tick: 1, type: 'cast', from: 0, side: 'light', character: 'tavio' };
  const run = (rules: [ModeId, DifficultyId] | null, n: number, a: Who, e: GameEvent, seat: number): string[] => {
    const t = new CueTracker();
    if (rules) t.setRules(...rules);
    t.push(room(1, n, a, 'brisa', [e]), 0);
    return t.texts(seat, 0);
  };

  it('R34 Jonas: na SURVIVAL Sexta 6 vagas o cabo não puxa; com 5 vagas ou na RACE puxa', () => {
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 6, 'jonas', pull, 1)).toEqual(['Cabo: peça do rival não se mexe']);
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 5, 'jonas', pull, 1)).toEqual(['Cabo: peça puxada pro meio']);
    expect(run(['RACE', 'FRIDAY_18H'], 6, 'jonas', pull, 1)).toEqual(['Cabo: peça puxada pro meio']);
    expect(run(null, 6, 'jonas', pull, 1)).toEqual(['Cabo: peça puxada pro meio']);
  });

  it('R34 Yara: na SURVIVAL Sexta 6 vagas a Planta Aprovada não dá escudo; fora dali dá', () => {
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 6, 'yara', shield, 0)).toEqual(['Planta Aprovada: sem escudo nesta partida']);
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 7, 'yara', shield, 0)).toEqual(['Planta Aprovada: +1 escudo']);
    expect(run(['SURVIVAL', 'STAFF'], 6, 'yara', shield, 0)).toEqual(['Planta Aprovada: +1 escudo']);
  });

  it('R22 Tavio: na SURVIVAL e na PUZZLE Sexta o Swarm não endireita; na RACE Sexta endireita', () => {
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 3, 'tavio', swarm, 0)).toEqual(['Swarm: nenhum bloco endireitado']);
    expect(run(['PUZZLE', 'FRIDAY_18H'], 3, 'tavio', swarm, 0)).toEqual(['Swarm: nenhum bloco endireitado']);
    expect(run(['RACE', 'FRIDAY_18H'], 3, 'tavio', swarm, 0)).toEqual(['Swarm: bloco endireitado']);
  });

  it('R31 Zeno: na SURVIVAL Sexta 6 vagas a magia não faz a peça pular, nem com corpo marcado `snap`', () => {
    const hit: GameEvent = { tick: 1, type: 'hit', from: 1, to: 0, side: 'dark', character: 'bento' };
    const go = (n: number) => {
      const t = new CueTracker();
      t.setRules('SURVIVAL', 'FRIDAY_18H');
      t.push(room(1, n, 'zeno', 'bento', [hit], [{ ...body(1), snap: true }]), 0);
      return t.texts(0, 0);
    };
    expect(go(6)).not.toContain('Layout Shift: peça pulou');
    expect(go(5)).toContain('Layout Shift: peça pulou');
  });

  it('R17 Yara: na RACE Sexta o hard drop diz -15%, como o sim', () => {
    const fall = (rules: [ModeId, DifficultyId]) => {
      const t = new CueTracker();
      t.setRules(...rules);
      t.push(room(1, 3, 'yara', 'brisa', [{ tick: 1, type: 'land', from: 0, hard: true }]), 0); // pouso em hard drop
      return t.texts(0, 0).filter((x) => x.startsWith('Acabamento'));
    };
    expect(fall(['RACE', 'FRIDAY_18H'])).toEqual(['Acabamento impecável: hard drop -15%']);
    expect(fall(['SURVIVAL', 'FRIDAY_18H'])).toEqual(['Acabamento impecável: hard drop -30%']);
  });
});

describe('CueTracker: Olga', () => {
  const duel = (a: CharacterId, b: CharacterId, events: GameEvent[]): MatchSnapshot =>
    ({ tick: 2, winner: null, seats: [{ ...seat(0, [body(1)]), character: a }, { ...seat(1, [body(2)]), character: b }], events });
  const hit = (from: number, to: number): GameEvent => ({ tick: 2, type: 'hit', from, to, side: 'dark', character: 'pedro' });

  it('Recurso: o texto do acerto mostra o prazo da Olga (metade); em quem nao e Olga, o prazo cheio', () => {
    const texts = (target: CharacterId) => {
      const t = new CueTracker();
      t.push(duel('pedro', target, [hit(0, 1)]), 0);
      return t.texts(1, 0);
    };
    expect(texts('olga')).toEqual(['Juros de mora: peça mais rápida por 2\u00a0s']);
    expect(texts('dorval')).toEqual(['Juros de mora: peça mais rápida por 4\u00a0s']);
  });

  it('Reconvencao: a magia que volta diz que voltou, em quem lancou', () => {
    const t = new CueTracker();
    t.push(duel('pedro', 'olga', [hit(0, 0)]), 0);
    expect(t.texts(0, 0)).toContain('Reconvenção: a magia voltou');
    expect(t.texts(1, 0)).toEqual([]);
  });
});

describe('CueTracker com o evento do sim: magia que nao mudou nada', () => {
  beforeAll(() => initPhysics());
  /** HUD de quem lancou (light) ou de quem levou (dark), com o snapshot real do sim. */
  const cue = (caster: CharacterId, target: CharacterId | null, side: 'light' | 'dark', prep: (m: Match) => void = () => {}): string[] => {
    const m = new Match({ seed: 42, seats: [{ character: caster }, { character: target }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter' });
    for (let i = 0; i < 60 && m.seats[0]!.lockedTicks > 0; i++) m.step(); // Dupla Conferencia do Felix: a peca nova trava os comandos
    prep(m);
    m.snapshot(); // so os eventos da magia
    m.seats[0]!.charge = 1;
    m.push(0, side === 'light' ? { t: 'magic', side } : { t: 'magic', side, target: 1 });
    m.step();
    const t = new CueTracker();
    t.push(m.snapshot(), 0);
    const out = t.texts(side === 'light' ? 0 : 1, 0);
    m.free();
    return out;
  };
  const land = (m: Match) => {
    const p = m.seats[1]!.active;
    m.push(1, { t: 'hard' });
    for (let i = 0; i < 600 && m.seats[1]!.active === p; i++) m.step();
  };

  it('Chamado transferido no Ari (sem hold): sem efeito; com hold, a peca vai pro hold', () => {
    expect(cue('rita', 'ari', 'dark')).toEqual(['Chamado transferido: sem efeito']);
    expect(cue('rita', null, 'dark')).toEqual(['Chamado transferido: peça foi pro hold']);
  });

  it('Baixa contabil com a torre vazia: sem efeito; com bloco pousado, o do topo sai', () => {
    expect(cue('gilda', null, 'dark')).toEqual(['Baixa contábil: sem efeito']);
    expect(cue('gilda', null, 'dark', land)).toEqual(['Baixa contábil: bloco do topo removido']);
  });

  it('Despacho sem magia dark a arquivar: sem efeito; com uma, arquivada', () => {
    expect(cue('vera', null, 'light')).toEqual(['Despacho: sem efeito']);
    expect(cue('vera', null, 'light', (m) => { m.seats[0]!.fastTicks = 30; })).toEqual(['Despacho: magias dark arquivadas']);
  });

  it('Corte de verba no alvo sem carga: sem efeito; com carga, zerada', () => {
    expect(cue('felix', null, 'dark', (m) => { m.seats[1]!.charge = 0; m.seats[1]!.chargeProgress = 0; })).toEqual(['Corte de verba: sem efeito']);
    expect(cue('felix', null, 'dark')).toEqual(['Corte de verba: carga da magia zerada']); // SURVIVAL: o alvo comeca com 1 carga
  });
});

describe('Hard drop: o sim diz no pouso (evento land), nao a velocidade de queda', () => {
  beforeAll(() => initPhysics());
  // RACE Sexta 18h: o soft drop da Yara sob os Juros de Mora do Pedro cai 2 x 1,56 x 1,5 x 3 = 14 m/s, acima dos 12 m/s
  // que a arena tomava por hard drop (tremor de camera e texto da Yara num soft drop).
  const drop = (cmd: Command) => {
    const m = new Match({ seed: 42, seats: [{ character: 'yara' }, { character: 'pedro' }], mode: 'RACE', difficulty: 'FRIDAY_18H', episode: 2, theme: 'datacenter' });
    const tracker = new CueTracker();
    tracker.setRules('RACE', 'FRIDAY_18H');
    const bursts: boolean[] = [];
    const sink: JuiceSink = { sound: () => {}, burst: (seat, hard) => { if (seat === 0) bursts.push(hard); }, beam: () => {}, flash: () => {} };
    const feed = () => {
      const s = m.snapshot();
      tracker.push(s, 0);
      for (const e of s.events) react(e, sink);
    };
    m.seats[1]!.charge = 1;
    m.push(1, { t: 'magic', side: 'dark', target: 0 }); // Juros de Mora: a peca da Yara cai 1,5x mais rapido
    m.push(0, cmd);
    const p = m.seats[0]!.active;
    for (let i = 0; i < 10 * PHYSICS.tickHz && m.seats[0]!.active === p; i++) {
      m.step();
      if (m.tick % SNAPSHOT_EVERY_TICKS === 0) feed();
    }
    feed();
    const out = { texts: tracker.texts(0, 0).filter((x) => x.startsWith('Acabamento')), bursts };
    m.free();
    return out;
  };

  it('soft drop a 14 m/s pousa sem tremor nem texto da Yara; o hard drop, com os dois', () => {
    expect(drop({ t: 'soft', on: true })).toEqual({ texts: [], bursts: [false] });
    expect(drop({ t: 'hard' })).toEqual({ texts: ['Acabamento impecável: hard drop -15%'], bursts: [true] });
  });
});

describe('main.ts passa as regras da sala para os textos', () => {
  it('applyRoom chama cues.setRules com modo e dificuldade', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/arena\.cues\.setRules\(c\.mode, c\.difficulty\)/);
  });
});
