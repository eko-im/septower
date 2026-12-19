// #159: a recusa bad_target so e de corrida se o proximo self do mesmo socket ja nao lista o alvo.
import { describe, expect, it } from 'vitest';
import { BadTargetLedger } from './bad-target.js';

describe('bad_target no playtest', () => {
  it('alvo fora do proximo self depois da recusa conta como corrida, nao como erro', () => {
    const l = new BadTargetLedger();
    l.onSelf('human0', [1, 2, 3]); // antes da recusa: nao decide nada
    l.reject('human0', 3);
    l.onSelf('human0', [1, 2]);
    l.finish();
    expect([l.stale, l.errors]).toEqual([1, {}]);
  });

  it('alvo ainda no proximo self (ativo na recusa) e erro, mesmo que saia depois', () => {
    const l = new BadTargetLedger();
    l.reject('human1', 2);
    l.onSelf('human1', [0, 2, 4]);
    l.onSelf('human1', [0, 4]); // saiu mais tarde: nao absolve a recusa
    l.finish();
    expect([l.stale, l.errors]).toEqual([0, { 'human1:bad_target': 1 }]);
  });

  it('self de outro cliente nao decide; recusa sem self depois e sem alvo conhecido sao erro', () => {
    const l = new BadTargetLedger();
    l.reject('human0', 4);
    l.reject('human0', null);
    l.onSelf('human1', []);
    l.finish();
    expect([l.stale, l.errors]).toEqual([0, { 'human0:bad_target': 2 }]);
  });
});
