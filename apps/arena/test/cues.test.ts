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
});
