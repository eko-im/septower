import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import { expect, it } from 'vitest';
import { withShutdown } from './campo.js';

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
