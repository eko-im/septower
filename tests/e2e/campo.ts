// Ambiente e portão do QR comuns ao campo virtual e aos aparelhos físicos do #42.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once, type EventEmitter } from 'node:events';
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { decodePng } from './png.js';
import { checkJoinUrl, readQr } from './qr.js';
import { lastOf, roomOf, until, type Screen } from './screens.js';

export const SOFTWARE_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

/** O processo do campo, não o Playwright, aguarda o encerramento das reservas antes de sair. */
export async function withShutdown(run: AbortController, main: () => Promise<void>,
  cleanup: (receipts: AbortSignal) => Promise<void>, source: EventEmitter = process) {
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  let active = run;
  const interrupt = (name: string) => active.abort(new Error(name));
  for (const name of signals) source.on(name, interrupt);
  try {
    await main();
  } finally {
    // Um novo sinal durante a limpeza pode interromper a espera pelos minutos, nunca o Stop da AWS.
    active = new AbortController();
    try { await cleanup(active.signal); }
    finally { for (const name of signals) source.off(name, interrupt); }
  }
}

/** O Playwright não aceita AbortSignal em click. Liberar o finally para fechar a TV e parar as reservas em paralelo. */
export async function watchArena<T>(signal: AbortSignal, work: () => Promise<T>) {
  signal.throwIfAborted();
  const listener = new AbortController();
  try {
    const aborted = once(signal, 'abort', { signal: listener.signal }).then(() => { throw signal.reason; });
    return await Promise.race([aborted, work()]);
  } finally {
    listener.abort();
  }
}

export function readKeyFile(path: string): string {
  const mode = statSync(path).mode & 0o777;
  if (mode & 0o077) throw new Error(`CAMPO_ACCESS_KEY_FILE precisa de permissao 0600 (tem ${mode.toString(8)})`);
  const key = readFileSync(path, 'utf8').trim();
  if (!key) throw new Error('CAMPO_ACCESS_KEY_FILE vazio');
  return key;
}

function freePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.once('error', fail);
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => ok(typeof a === 'object' && a ? a.port : 0));
    });
  });
}

/** A arena mostra o QR para *.localhost e para o endereço HTTPS temporário do túnel. */
export async function startLocal(expose?: (port: number) => Promise<string>) {
  const port = await freePort();
  const base = expose ? await expose(port) : `http://campo.localhost:${port}`;
  const key = randomBytes(24).toString('base64url');
  // Não herdar credenciais nem overrides de desenvolvimento. Google ligado só para emitir o convite de sala.
  const env = {
    PATH: process.env.PATH, PORT: String(port), HOST: '127.0.0.1', PUBLIC_URL: base,
    SEPTOWER_ACCESS_KEY: key,
    SEPTOWER_GOOGLE_CLIENT_ID: 'campo-virtual.apps.googleusercontent.com',
    SEPTOWER_GOOGLE_CLIENT_SECRET: randomBytes(24).toString('base64url'),
    SEPTOWER_SESSION_SECRET: randomBytes(32).toString('base64url'),
    SEPTOWER_GOOGLE_DOMAINS: '*',
  };
  // Sem processo intermediário do CLI do tsx: SIGTERM chega ao servidor, inclusive se a inicialização falhar.
  const cwd = fileURLToPath(new URL('../../', import.meta.url));
  const server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], { cwd, env, stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    await new Promise<void>((ok, fail) => {
      const timer = setTimeout(() => fail(new Error('servidor local não subiu em 30 s')), 30_000);
      const stop = (err?: Error) => { clearTimeout(timer); err ? fail(err) : ok(); };
      server.once('error', stop);
      server.once('exit', (code) => stop(new Error(`servidor local saiu (${code})`)));
      server.stdout.on('data', (data: Buffer) => { if (/arena http:\/\/\S+\/arena\//.test(data.toString())) stop(); });
    });
    return { base, key, server, loopback: `http://127.0.0.1:${port}` };
  } catch (e) {
    server.kill('SIGTERM');
    throw e;
  }
}

/** O link vem dos pixels da TV inteira, nunca do DOM. Até passar pelo portão, os PNG ficam em memória. */
export async function readArenaQr(arena: Screen, base: string, key: string, publicBase = base, signal?: AbortSignal) {
  const page = arena.page;
  await page.goto(`${base}/arena/?k=${encodeURIComponent(key)}&engine=webgl&quality=low`);
  const keyCleared = !new URL(page.url()).searchParams.has('k');
  await page.waitForSelector('.lobby .code:not(:empty)');
  const code: string = ((await page.textContent('.lobby .code')) ?? '').trim();
  const selects = page.locator('.lobby select');
  await selects.nth(2).selectOption('RACE');
  await selects.nth(3).selectOption('INTERN');
  await until(arena, 'config RACE/INTERN sem bots', (m) => {
    const c = lastOf(m, 'room')?.state.config;
    return c?.mode === 'RACE' && c.difficulty === 'INTERN' && c.bots === 0;
  }, undefined, signal);
  await page.waitForFunction(() => {
    const q = document.querySelector<HTMLImageElement>('.lobby .qr');
    return !!q && !q.hidden && q.complete && q.naturalWidth > 0;
  });
  const tvPng: Buffer = await page.screenshot();
  const cropPng: Buffer = await page.locator('.lobby .qr').screenshot();
  const tvQr = readQr(decodePng(tvPng));
  if (!tvQr) throw new Error('QR ilegível no screenshot da arena: o link não foi aberto');
  const decoded = tvQr.data;
  const link = checkJoinUrl(decoded, new URL(publicBase).origin, code);
  const same = {
    crop: readQr(decodePng(cropPng))?.data === decoded,
    server: roomOf(arena)?.joinUrl === decoded,
    printed: ((await page.textContent('.lobby .url')) ?? '').trim() === decoded,
  };
  const cleared = keyCleared && link.ok && same.crop && same.server && same.printed;
  return { tvPng, cropPng, tvQr, code, keyCleared, decoded, link, same, cleared };
}
