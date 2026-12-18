import { EventEmitter } from 'node:events';
import { expect, it } from 'vitest';
import { isolationOf, observeGesture, type Gesture } from './campo-gesture.js';
import { watch } from './screens.js';

function room() {
  const page = new EventEmitter();
  const arena = watch('TV', page);
  const ws = new EventEmitter();
  page.emit('websocket', ws);
  const send = (message: object) => ws.emit('framereceived', { payload: JSON.stringify(message) });
  const shape = (id: number, vertical = false) => send({ t: 'shapes', shapes: [{ id, cells: [[0, 0, 0], vertical ? [0, 1, 0] : [1, 0, 0]] }] });
  let tick = 0;
  function frame(x: number, otherId: number, otherX = 0) {
    const seat = (index: number, id: number, x: number) => ({ index, effects: [], bodies: [{ id, pos: { x } }] });
    send({ t: 'snapshot', snap: { tick: ++tick, seats: [seat(0, 1, x), seat(1, otherId, otherX)] } });
  }
  shape(1); shape(2); shape(3);
  frame(0, 2);
  const probe = (tap: () => Promise<void>) => observeGesture(arena, 0, 1, tap, new AbortController().signal);
  return { frame, shape, probe, arena };
}

it('retém a interferência vista antes de a peça vizinha pousar durante o gesto', async () => {
  const { frame, shape, probe } = room();
  const proof = await probe(async () => {
    frame(0.5, 2, 0.5);
    shape(1, true);
    frame(0.5, 3);
  });
  expect(proof).toMatchObject({ moved: true, turned: true, comparisons: 1, isolation: 'violated' });
});

it('não conta o snapshot de referência quando a primeira atualização já mostra outra peça', async () => {
  const { frame, shape, probe } = room();
  const proof = await probe(async () => {
    shape(1, true);
    frame(0.5, 3);
  });
  expect(proof).toMatchObject({ moved: true, turned: true, comparisons: 0, isolation: 'unverified' });
});

it('uma comparação anterior ao efeito não basta se a peça vizinha já mudou no giro', async () => {
  const { frame, shape, probe } = room();
  const proof = await probe(async () => {
    frame(0.5, 2);
    shape(1, true);
    frame(0.5, 3);
  });
  expect(proof.isolation).toBe('unverified');
});

it('aceita o isolamento medido nos dois efeitos mesmo se o vizinho pousar na pausa final', async () => {
  const { frame, shape, probe, arena } = room();
  const proof = await probe(async () => {
    frame(0.5, 2);
    shape(1, true);
    frame(0.5, 2);
    frame(0.5, 3);
  });
  expect(proof).toMatchObject({ moved: true, turned: true, comparisons: 2, isolation: 'verified' });
  expect(arena.waiters.size).toBe(0);
});

it('mantém a prova de um giro cruzado transitório até a resposta do Appium', async () => {
  const { frame, shape, probe } = room();
  const proof = await probe(async () => {
    shape(1, true);
    frame(0.5, 2);
    shape(2, true);
    frame(0.5, 2);
    frame(0.5, 3);
  });
  expect(proof.isolation).toBe('violated');
});

it('desinscreve as observações se o Appium falhar durante o gesto', async () => {
  const { arena, probe } = room();
  await expect(probe(async () => { throw new Error('toque perdido'); })).rejects.toThrow('toque perdido');
  expect(arena.waiters.size).toBe(0);
});

it('só aprova um gesto completo e nunca apaga interferência de outra tentativa', () => {
  const ok: Gesture = { id: 1, moved: true, turned: true, isolation: 'verified', comparisons: 2 };
  const missed: Gesture = { ...ok, id: 2, isolation: 'unverified', comparisons: 0 };
  expect(isolationOf([missed])).toBe('unverified');
  expect(isolationOf([missed, { ...ok, turned: false }])).toBe('unverified');
  expect(isolationOf([missed, ok])).toBe('verified');
  expect(isolationOf([{ ...ok, isolation: 'violated' }, ok])).toBe('violated');
});
