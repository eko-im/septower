// #159: a recusa bad_target so e de corrida se o alvo ja saiu no momento dela (2o snapshot depois).
import { describe, expect, it } from 'vitest';
import { BadTargetLedger, type SeatState } from './bad-target.js';

const seats = (out: number[]): SeatState[] => Array.from({ length: 7 }, (_, index) => ({ index, eliminated: out.includes(index), finished: false }));

describe('bad_target no playtest', () => {
  it('alvo ja fora no 2o snapshot depois da recusa conta como corrida, nao como erro', () => {
    const l = new BadTargetLedger();
    l.reject('human0', 3);
    l.onSnapshot(seats([])); // pode ter saido do servidor antes do comando
    l.onSnapshot(seats([3]));
    l.finish(seats([3]));
    expect([l.stale, l.errors]).toEqual([1, {}]);
  });

  it('alvo ainda ativo na recusa e eliminado depois continua erro de protocolo', () => {
    const l = new BadTargetLedger();
    l.reject('human1', 2);
    l.onSnapshot(seats([]));
    l.onSnapshot(seats([]));
    l.onSnapshot(seats([2])); // saiu mais tarde: nao absolve a recusa
    l.finish(seats([2]));
    expect([l.stale, l.errors]).toEqual([0, { 'human1:bad_target': 1 }]);
  });

  it('recusa sem alvo conhecido e erro; recusa pendente no fim decide pelo estado final', () => {
    const l = new BadTargetLedger();
    l.reject('human0', null);
    l.reject('human0', 4);
    l.onSnapshot(seats([]));
    l.finish(seats([4]));
    expect([l.stale, l.errors]).toEqual([1, { 'human0:bad_target': 1 }]);
  });
});
