import { EventEmitter, once } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import { expect, it, vi } from 'vitest';
import { watchArena, withShutdown } from './campo.js';
import { until, type Screen } from './screens.js';

it.each(['SIGINT', 'SIGTERM', 'SIGHUP'])('%s interrompe o campo, não o encerramento das duas reservas', async (name) => {
  const events = new EventEmitter();
  const run = new AbortController();
  const released: string[] = [];
  const task = withShutdown(run, async () => {
    events.emit(name, name);
    run.signal.throwIfAborted();
  }, async (receipts) => {
    await Promise.all(['iPhone', 'Android'].map(async (device) => {
      await setImmediate();
      receipts.throwIfAborted();
      released.push(device);
    }));
  }, events);
  await expect(task).rejects.toThrow(name);
  expect(released.sort()).toEqual(['Android', 'iPhone']);
  expect(events.listenerCount(name)).toBe(0);
});

it('o prazo da reserva interrompe a espera da TV sem depender de outra mensagem', async () => {
  vi.useFakeTimers();
  try {
    const arena: Screen = { page: null, name: 'TV', msgs: [], errors: [], waiters: new Set() };
    const run = new AbortController();
    const limit = new Error('limite das reservas');
    const released: string[] = [];
    const task = withShutdown(run, async () => {
      await until(arena, 'vagas prontas', () => false, 60_000, run.signal);
    }, async () => { released.push('stop'); }, new EventEmitter());
    run.abort(limit);
    await expect(task).rejects.toBe(limit);
    expect(released).toEqual(['stop']);
    expect(arena.waiters.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    await expect(until(arena, 'rodada iniciada', () => true, 60_000, run.signal)).rejects.toBe(limit);
  } finally {
    vi.useRealTimers();
  }
});

it('Ctrl+C libera a reserva mesmo com o clique Iniciar bloqueado até fechar a TV', async () => {
  const events = new EventEmitter();
  const run = new AbortController();
  const trace: string[] = [];
  const click = async () => {
    trace.push('aguardando botão habilitado');
    await once(events, 'close');
    throw new Error('TV fechada');
  };
  const task = withShutdown(run, () => watchArena(run.signal, click), async () => {
    trace.push('stop');
    events.emit('close');
  }, events);
  events.emit('SIGINT', 'SIGINT');
  await expect(task).rejects.toThrow('SIGINT');
  expect(trace).toEqual(['aguardando botão habilitado', 'stop']);
  expect(events.listenerCount('close')).toBe(0);
});
