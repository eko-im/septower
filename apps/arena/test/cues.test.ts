// CueTracker: a peca forcada por supremo (sim.ts forcedNext) vence a acoplada do Nelcael e nao leva o selo.
import { describe, expect, it } from 'vitest';
import type { BodySnapshot, GameEvent, MatchSnapshot, PieceKind, SeatSnapshot } from '@septower/shared/view';
import { CueTracker } from '../src/cues.js';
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
