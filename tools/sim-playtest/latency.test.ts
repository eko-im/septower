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

  // R7 (medido em SURVIVAL/PLENO/ep2/3p/s1027): sob cors o toque em tick par some; o passo do
  // toque seguinte era creditado a ele (282 ms). context-switch: passo invertido bate na borda (257 ms).
  for (const fx of ['cors', 'context-switch']) {
    it(`toque com ${fx} na TV que nao andou nao recebe o passo do toque seguinte`, () => {
      const tv = new Tv();
      const m = new LatencyMeter(tv);
      tv.update(snap(0, 0, [fx])); m.onSnapshot(0);
      m.sent(0, 7, 0, 0, 0); // o jogo descartou (ou bateu na borda)
      tv.update(snap(0, 0, [fx])); m.onSnapshot(250);
      tv.update(snap(0)); m.onSnapshot(260); // efeito acabou
      m.sent(0, 7, 0, 0, 260); // este anda
      tv.update(snap(-0.5)); m.onSnapshot(290);
      expect(m.samples).toEqual([30]);
      expect(m.locked).toBe(1);
    });

    it(`toque com ${fx} na TV que andou continua no p99, mesmo lento`, () => {
      const tv = new Tv();
      const m = new LatencyMeter(tv);
      tv.update(snap(0, 0, [fx])); m.onSnapshot(0);
      m.sent(0, 7, 0, 0, 0);
      tv.update(snap(0, 0, [fx])); m.onSnapshot(100);
      tv.update(snap(0.5, 0, [fx])); m.onSnapshot(180);
      expect(m.samples).toEqual([180]);
      expect(m.locked).toBe(0);
    });
  }

  it('efeito que nao barra o passo nao tira o toque do p99', () => {
    const tv = new Tv();
    const m = new LatencyMeter(tv);
    tv.update(snap(0, 0, ['crisis'])); m.onSnapshot(0);
    m.sent(0, 7, 0, 0, 0);
    tv.update(snap(0.5, 0, ['crisis'])); m.onSnapshot(120);
    expect(m.samples).toEqual([120]);
    expect(m.locked).toBe(0);
  });

  // R12 (medido em RACE/PLENO/ep1/5p/s1007): o mover bateu na torre, nao andou, e ganhou o passo
  // do toque seguinte (258,7 ms). Sem efeito na TV, o medidor nao sabe que o jogo recusou.
  it('sem efeito, toque que bateu na torre nao recebe o passo do toque seguinte', () => {
    const tv = new Tv();
    const m = new LatencyMeter(tv);
    tv.update(snap(0)); m.onSnapshot(0);
    m.sent(0, 7, 0, 0, 0); // bateu na torre: o jogo recusa na hora
    tv.update(snap(0)); m.onSnapshot(66);
    tv.update(snap(0)); m.onSnapshot(200);
    m.sent(0, 7, 0, 0, 250); // este anda
    tv.update(snap(-0.5)); m.onSnapshot(266);
    expect(m.samples).toEqual([16]);
    expect(m.locked).toBe(1);
  });

  it('servidor lento com toque repetido ainda aparece: o toque novo segue medido', () => {
    const tv = new Tv();
    const m = new LatencyMeter(tv);
    tv.update(snap(0)); m.onSnapshot(0);
    m.sent(0, 7, 0, 0, 0);
    tv.update(snap(0)); m.onSnapshot(90);
    m.sent(0, 7, 0, 0, 100); // pessoa impaciente toca de novo
    tv.update(snap(0.5)); m.onSnapshot(180);
    expect(m.samples).toEqual([80]);
    expect(m.locked).toBe(1);
  });

  it('cors que chega depois do toque tambem tira o toque velho do p99 ao tocar de novo', () => {
    const tv = new Tv();
    const m = new LatencyMeter(tv);
    tv.update(snap(0)); m.onSnapshot(0);
    m.sent(0, 7, 0, 0, 0);
    tv.update(snap(0, 0, ['cors'])); m.onSnapshot(100); // cors chegou; o toque sumiu
    m.sent(0, 7, 0, 0, 150);
    tv.update(snap(0)); m.onSnapshot(260);
    tv.update(snap(-0.5)); m.onSnapshot(290);
    expect(m.samples).toEqual([140]);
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
