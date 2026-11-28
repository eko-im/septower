// Latencia p99 do playtest (#33): toque dado com a vaga travada e descartado pelo servidor.
// O metodo antigo creditava a esse toque o deslocamento do toque seguinte, ja depois da trava,
// e a trava inteira entrava no p99 (medido: 135, 260 e 385 ms, todos toques travados).
import type { MatchSnapshot } from '@septower/shared';
import { describe, expect, it } from 'vitest';
import { LatencyMeter, Tv } from './sim.js';

const snap = (x: number, lockedTicks = 0, effects: string[] = []) => ({
  tick: 0, events: [],
  seats: [{ index: 0, lockedTicks, effects: effects.map((id) => ({ id, ticksLeft: 10 })), bodies: [{ id: 7, pos: { x, y: 5, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 } }] }],
}) as unknown as MatchSnapshot;

describe('LatencyMeter do playtest simulado', () => {
  it('toque com a vaga travada nao vira amostra; so o toque que moveu a peca conta', () => {
    const tv = new Tv();
    const m = new LatencyMeter(tv);
    tv.update(snap(0, 40)); m.onSnapshot(0);
    m.sent(0, 7, 0, 0, 0); // travada: o servidor descarta
    tv.update(snap(0, 0)); m.onSnapshot(330); // trava acabou; a peca nao andou
    m.sent(0, 7, 0, 0, 340); // destravada: este move a peca
    tv.update(snap(0.5, 0)); m.onSnapshot(360);
    expect(m.samples).toEqual([20]);
    expect(m.locked).toBe(1);
    expect(m.expired).toBe(0);
  });

  it('trava que chega depois do toque e antes do deslocamento tambem sai do p99', () => {
    const tv = new Tv();
    const m = new LatencyMeter(tv);
    tv.update(snap(0)); m.onSnapshot(0);
    m.sent(0, 7, 0, 0, 0);
    tv.update(snap(0, 0, ['status-modal'])); m.onSnapshot(30);
    expect(m.samples).toEqual([]);
    expect(m.locked).toBe(1);
  });

  it('latencia real alta continua aparecendo (a regra nao esconde servidor lento)', () => {
    const tv = new Tv();
    const m = new LatencyMeter(tv);
    tv.update(snap(0)); m.onSnapshot(0);
    m.sent(0, 7, 0, 0, 0);
    tv.update(snap(0)); m.onSnapshot(200);
    tv.update(snap(0.5)); m.onSnapshot(300);
    expect(m.samples).toEqual([300]);
  });
});
