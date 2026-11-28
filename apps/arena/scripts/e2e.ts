// Partida de verdade: servidor real + arena em Chromium headless (WebGL2). Prova o caminho /ws -> snapshot -> 3D.
// Uso (depois de `npm run build`): PLAYWRIGHT=/caminho/node_modules/playwright npx tsx apps/arena/scripts/e2e.ts [--out DIR]
// Fluxo: cria a sala, liga 7 bots, meta de 2 m (devGoalHeight), Iniciar, espera snapshots e resultado.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startServer } from '../../server/src/server.js';

const here = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const out = resolve(outIdx >= 0 ? args[outIdx + 1]! : join(tmpdir(), 'septower-shots'));
mkdirSync(out, { recursive: true });
const pwPath = process.env.PLAYWRIGHT;
const pw = pwPath ? await import(pathToFileURL(/\.m?js$/.test(pwPath) ? pwPath : join(pwPath, 'index.mjs')).href) : await import('playwright' as string);
const { chromium } = pw.default ?? pw;

const server = await startServer({
  port: 0, host: '127.0.0.1', publicUrl: 'http://192.168.0.10:8080', devGoalHeight: 2,
  staticDirs: { arena: join(here, 'dist'), play: join(here, '../controller/dist') },
});
const fail: string[] = [];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.port}/arena/?engine=webgl&quality=low`);
  await page.waitForSelector('.lobby .code:not(:empty)', { timeout: 30000 });
  await page.selectOption('.lobby select >> nth=2', 'SURVIVAL');
  await page.waitForTimeout(200);
  await page.selectOption('.lobby select >> nth=4', '7');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, 'e2e-lobby.png') });
  await page.click('.lobby button.big');
  // Snapshots chegando e cubos na tela.
  await page.waitForFunction(() => (window as any).__arena.stats().cubes > 0, null, { timeout: 30000 });
  await page.waitForTimeout(3000);
  const mid = await page.evaluate(() => (window as any).__arena.stats());
  await page.screenshot({ path: join(out, 'e2e-match.png') });
  await page.waitForSelector('.results:not([hidden])', { timeout: 120000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, 'e2e-results.png') });
  const title = await page.textContent('.results h1');
  const end = await page.evaluate(() => (window as any).__arena.stats());
  const sounds = await page.evaluate(() => (window as any).__arena.sounds());
  console.log(JSON.stringify({ mid: { cubes: mid.cubes, drawCalls: mid.drawCalls }, seen: end.seen, sounds, title, errors, server: server.stats() }, null, 2));
  if (end.seen.land <= 0) fail.push('nenhum evento land chegou');
  if (mid.cubes <= 0) fail.push('nenhum cubo desenhado na partida');
  if (!title) fail.push('tela de resultado sem titulo');
  if (errors.length) fail.push(`erros na pagina: ${errors.join(' | ')}`);
} finally {
  await browser.close();
  await server.close();
}
if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
console.log('e2e: ok');
