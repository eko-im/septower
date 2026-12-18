// PLAYWRIGHT do teste de processo: entrega um QR real ao decodificador e nunca acessa a rede.
import { EventEmitter, once } from 'node:events';
import { writeSync } from 'node:fs';
import { encodePng, render } from './qr-fixture.js';

const base = process.env.CAMPO_BASE;
const joinUrl = `${base}/play/?j=convite-ficticio&room=ABCD`;
const png = encodePng(render(joinUrl, 6, 24, 8, 4));
const screenshot = () => png;
let sessions = 0;
globalThis.fetch = async (_url, init) => {
  const signal = init!.signal!;
  const cancelled = once(signal, 'abort');
  if (++sessions === 2) {
    writeSync(1, 'duas-reservas-ativas\n');
    // Reproduzir a janela em que o pai do CLI tsx matava o processo ocupado antes do tratamento de SIGINT.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
  await cancelled;
  throw signal.reason;
};

export const chromium = {
  async launch() {
    const page = new EventEmitter();
    return {
      async close() {},
      newPage: () => Object.assign(page, {
        goto() {
          const ws = new EventEmitter();
          page.emit('websocket', ws);
          const state = { joinUrl, config: { mode: 'RACE', difficulty: 'INTERN', bots: 0 } };
          ws.emit('framereceived', { payload: JSON.stringify({ t: 'room', state }) });
        },
        url: () => `${base}/arena/`,
        textContent: (selector: string) => selector === '.lobby .code' ? 'ABCD' : joinUrl,
        locator: () => ({ nth: () => ({ selectOption() {} }), screenshot }),
        waitForSelector() {}, waitForFunction() {}, screenshot,
      }),
    };
  },
};
