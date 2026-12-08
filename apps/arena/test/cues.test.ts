// CueTracker: a peca forcada por supremo (sim.ts forcedNext) vence a acoplada do Nelcael e nao leva o selo.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BodySnapshot, GameEvent, MatchSnapshot, PieceKind, SeatSnapshot } from '@septower/shared/view';
import { CueTracker } from '../src/cues.js';
import type { DifficultyId, ModeId } from '../src/shared.js';
import { FIXTURE } from '../src/demo.js';

const { bodies: _b, ...seat0 } = FIXTURE.seats[0]!;
const body = (id: number, kind: PieceKind = 'O'): BodySnapshot => ({ id, kind, pos: { x: 0, y: id, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 } });
const seat = (index: number, bodies: BodySnapshot[]): SeatSnapshot =>
  ({ ...seat0, index, character: index === 0 ? 'nelcael' : 'suleiman', effects: [], bodies });
const snap = (tick: number, mine: BodySnapshot[], events: GameEvent[] = []): MatchSnapshot =>
  ({ tick, winner: null, seats: [seat(0, mine), seat(1, [body(90)])], events });

describe('CueTracker: acoplada do Nelcael', () => {
  it('MEGA6 do Pivot (Suleiman dark) nao e a acoplada; a proxima MEGA6 sem supremo e', () => {
    const t = new CueTracker();
    t.push(snap(1, [body(1)]), 0);
    t.push(snap(2, [body(1)], [{ tick: 2, type: 'hit', from: 1, to: 0, side: 'dark', character: 'suleiman' }]), 33);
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

describe('CueTracker: solda da Lauma', () => {
  const lauma = (index: number, bodies: BodySnapshot[]): SeatSnapshot => ({ ...seat(index, bodies), character: 'lauma' });
  it('peca que pousa depois do cast (mesmo snapshot) fica fora da solda', () => {
    const t = new CueTracker();
    // No cast: pousados 1,2,3 e ativa 4. Antes do broadcast a 4 pousa e nasce a 5.
    const events: GameEvent[] = [
      { tick: 10, type: 'cast', from: 0, side: 'light', character: 'lauma' },
      { tick: 11, type: 'land', from: 0 },
    ];
    t.push({ tick: 12, winner: null, seats: [lauma(0, [1, 2, 3, 4, 5].map((i) => body(i))), seat(1, [body(90)])], events }, 0);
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
  /** n vagas: vaga 0 = `a`, vaga 1 = `b`, o resto suleiman. */
  const room = (tick: number, n: number, a: Who, b: Who, events: GameEvent[], mine?: BodySnapshot[]): MatchSnapshot =>
    ({ tick, winner: null, seats: Array.from({ length: n }, (_, i) => at(i, i === 0 ? a : i === 1 ? b : 'suleiman', i === 0 ? mine : undefined)), events });
  const lasso: GameEvent = { tick: 1, type: 'hit', from: 0, to: 1, side: 'dark', character: 'rafael' };
  const shield: GameEvent = { tick: 1, type: 'cast', from: 0, side: 'light', character: 'rose' };
  const swarm: GameEvent = { tick: 1, type: 'cast', from: 0, side: 'light', character: 'emilson' };
  const run = (rules: [ModeId, DifficultyId] | null, n: number, a: Who, e: GameEvent, seat: number): string[] => {
    const t = new CueTracker();
    if (rules) t.setRules(...rules);
    t.push(room(1, n, a, 'lauma', [e]), 0);
    return t.texts(seat, 0);
  };

  it('R34 Rafael: na SURVIVAL Sexta 6 vagas o laço não puxa; com 5 vagas ou na RACE puxa', () => {
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 6, 'rafael', lasso, 1)).toEqual(['Laço: peça do rival não se mexe']);
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 5, 'rafael', lasso, 1)).toEqual(['Laço: peça puxada pro meio']);
    expect(run(['RACE', 'FRIDAY_18H'], 6, 'rafael', lasso, 1)).toEqual(['Laço: peça puxada pro meio']);
    expect(run(null, 6, 'rafael', lasso, 1)).toEqual(['Laço: peça puxada pro meio']);
  });

  it('R34 Rose: na SURVIVAL Sexta 6 vagas a Planta Aprovada não dá escudo; fora dali dá', () => {
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 6, 'rose', shield, 0)).toEqual(['Planta Aprovada: sem escudo nesta partida']);
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 7, 'rose', shield, 0)).toEqual(['Planta Aprovada: +1 escudo']);
    expect(run(['SURVIVAL', 'STAFF'], 6, 'rose', shield, 0)).toEqual(['Planta Aprovada: +1 escudo']);
  });

  it('R22 Emilson: na SURVIVAL e na PUZZLE Sexta o Swarm não endireita; na RACE Sexta endireita', () => {
    expect(run(['SURVIVAL', 'FRIDAY_18H'], 3, 'emilson', swarm, 0)).toEqual(['Swarm: nenhum bloco endireitado']);
    expect(run(['PUZZLE', 'FRIDAY_18H'], 3, 'emilson', swarm, 0)).toEqual(['Swarm: nenhum bloco endireitado']);
    expect(run(['RACE', 'FRIDAY_18H'], 3, 'emilson', swarm, 0)).toEqual(['Swarm: bloco endireitado']);
  });

  it('R31 Fernando: na SURVIVAL Sexta 6 vagas a magia não faz a peça pular, nem com corpo marcado `snap`', () => {
    const hit: GameEvent = { tick: 1, type: 'hit', from: 1, to: 0, side: 'dark', character: 'samuel' };
    const go = (n: number) => {
      const t = new CueTracker();
      t.setRules('SURVIVAL', 'FRIDAY_18H');
      t.push(room(1, n, 'fernando', 'samuel', [hit], [{ ...body(1), snap: true }]), 0);
      return t.texts(0, 0);
    };
    expect(go(6)).not.toContain('Layout Shift: peça pulou');
    expect(go(5)).toContain('Layout Shift: peça pulou');
  });

  it('R17 Rose: na RACE Sexta o hard drop diz -15%, como o sim', () => {
    const fall = (rules: [ModeId, DifficultyId]) => {
      const t = new CueTracker();
      t.setRules(...rules);
      const p = (tick: number, y: number): BodySnapshot => ({ ...body(1), pos: { x: 0, y, z: 0 } });
      t.push(room(1, 3, 'rose', 'lauma', [], [p(1, 10)]), 0);
      t.push(room(13, 3, 'rose', 'lauma', [], [p(13, 7)]), 0); // 3 m em 0,1 s = 30 m/s
      return t.texts(0, 0).filter((x) => x.startsWith('Acabamento'));
    };
    expect(fall(['RACE', 'FRIDAY_18H'])).toEqual(['Acabamento impecável: hard drop -15%']);
    expect(fall(['SURVIVAL', 'FRIDAY_18H'])).toEqual(['Acabamento impecável: hard drop -30%']);
  });
});

describe('main.ts passa as regras da sala para os textos', () => {
  it('applyRoom chama cues.setRules com modo e dificuldade', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/arena\.cues\.setRules\(c\.mode, c\.difficulty\)/);
  });
});
