// #42: o QR vem da TV local. Só os controles usam os aparelhos físicos, uma reserva medida por plataforma.
import { spawn, type ChildProcess } from 'node:child_process';
import { on, once } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { APPIUM_DOC, Phone, prepareFarm } from './campo-appium.js';
import { SOFTWARE_GL, readArenaQr, startLocal } from './campo.js';
import { redact } from './qr.js';
import { GRID_STEP, HARD_MIN_MS, activeBody, aim, fastestActive, resultsOf, roomOf, seatOf, shapeKey, shapeOf, until, watch, type Screen } from './screens.js';

const parent = join(homedir(), '.local/state/omp/septower-1218/campo-device-farm');
mkdirSync(parent, { recursive: true, mode: 0o700 });
chmodSync(parent, 0o700);
const out = mkdtempSync(join(parent, 'rodada-'));
const secrets: string[] = [];
const scrub = (s: string) => secrets.reduce((text, value) => text.replaceAll(value, '<redacted>'), redact(s))
  .replace(/\/remote-endpoint\/[^\s"'<>]+/g, '/remote-endpoint/<redacted>');
const failures: string[] = [];
const screenshots: string[] = [];
const report: Record<string, unknown> = { ranAt: new Date().toISOString(), appiumDoc: APPIUM_DOC, screenshots, failures };
function fail(where: string, error: unknown) {
  const message = scrub(`${where}: ${String(error)}`);
  failures.push(message);
  console.error(message);
}
function save(name: string, png: Buffer) {
  const path = join(out, `${name}.png`);
  writeFileSync(path, png, { mode: 0o600 });
  screenshots.push(path);
}

const abort = new AbortController();
const { signal } = abort;
for (const name of ['SIGINT', 'SIGTERM'] as const) process.on(name, () => abort.abort(new Error(name)));
let tunnel: ChildProcess | undefined;
let server: ChildProcess | undefined;
async function expose(port: number) {
  const child = spawn(process.env.CLOUDFLARED ?? 'cloudflared', ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'],
    { stdio: ['ignore', 'ignore', 'pipe'], env: { PATH: process.env.PATH, HOME: out } });
  tunnel = child;
  child.once('error', (e) => child.stderr.destroy(e));
  let log = '';
  for await (const [chunk] of on(child.stderr, 'data', { close: ['end', 'close'], signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]) })) {
    log += chunk.toString();
    const base = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
    if (base) return base;
  }
  throw new Error(`cloudflared terminou sem URL: ${log.trim().split('\n').at(-1)}`);
}
async function stopChild(child?: ChildProcess) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exit = once(child, 'exit');
  child.kill('SIGTERM');
  const force = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { await exit; } finally { clearTimeout(force); }
}
async function waitForTunnel(base: string) {
  const deadline = Date.now() + 45_000;
  let last: unknown;
  do {
    try {
      const response = await fetch(`${base}/healthz`, { redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) });
      if (response.ok && (await response.text()).trim() === 'ok') return;
      last = `HTTP ${response.status}`;
    } catch (e) { last = e; }
    await sleep(1000, undefined, { signal });
  } while (Date.now() < deadline);
  throw new Error(`túnel sem /healthz em 45 s: ${last}`);
}

async function joinRoom(p: Phone, url: string, code: string) {
  await p.connect();
  await p.open(url);
  await p.element('#net', 'conectado');
  const prefilled = await p.read<boolean>(`
    const u = new URL(location.href);
    return !u.searchParams.has('j') && !u.searchParams.has('k') && document.querySelector('#room').value.toUpperCase() === arguments[0]`, code);
  if (!prefilled) throw new Error('sala incorreta ou credencial ainda na barra');
  save(`${p.label}-entrar`, await p.screenshot());
  await p.enterName();
  await p.tap('#join button[type=submit]');
  await p.tap('#cards .card', p.character);
  await p.element('#cards .card.mine', p.character);
  await p.tap('#ready');
  await p.element('#ready.on');
  save(`${p.label}-pronto`, await p.screenshot());
}

/** Isolar os toques: girar e mover têm que mudar o mesmo corpo ativo de quem tocou, e não o do vizinho. */
async function play(arena: Screen, players: Phone[]) {
  await until(arena, 'vagas prontas', () => players.every((p) => roomOf(arena)?.seats.some((s) =>
    s.connected && s.ready && !s.bot && s.name === p.label && s.character === p.character)));
  await arena.page.click('.lobby button.big');
  await until(arena, 'rodada iniciada', () => roomOf(arena)?.phase === 'playing');
  const over = () => signal.aborted || roomOf(arena)?.phase === 'results';
  const seats = players.map((p) => {
    const index = roomOf(arena)?.seats.find((s) => s.name === p.label && s.character === p.character)?.matchIndex;
    if (index == null) throw new Error(`${p.label} sem vaga na partida`);
    return { p, index, proof: { label: p.label, index, character: p.character, rotated: -1, moved: -1, drops: 0, speed: 0 } };
  });
  report.inputs = seats.map(({ proof }) => proof);
  const piece = (index: number) => {
    const body = activeBody(seatOf(arena, index));
    const cells = body && shapeOf(arena, body.id);
    return body && cells && { id: body.id, x: body.pos.x, shape: shapeKey(cells) };
  };
  await Promise.all(seats.map(async ({ p }) => {
    await p.element('#s-play:not([hidden]) #pad-act button[data-action="hard"]');
    save(`${p.label}-jogando`, await p.screenshot());
  }));
  for (const { p, index, proof } of seats) {
    const other = seats.find((s) => s.index !== index);
    for (let attempt = 0; attempt < 4 && !over(); attempt++) {
      const before = await until(arena, `peça de ${p.label}`, () => piece(index));
      const neighbor = other && piece(other.index);
      await p.tap('#pad-act button[data-action="rotZn"]');
      const turned = await until(arena, 'giro', () => {
        const now = piece(index);
        return now && now.id === before.id && now.shape !== before.shape;
      }, 2000).catch(() => false);
      if (!turned) continue;
      proof.rotated = before.id;
      const dir = before.x > 0 ? -1 : 1;
      await p.tap(`#pad-move button[data-action="${dir < 0 ? 'left' : 'right'}"]`);
      const moved = await until(arena, 'movimento', () => {
        const now = piece(index);
        return now && now.id === before.id && (now.x - before.x) * dir >= GRID_STEP / 2;
      }, 2000).catch(() => false);
      const after = other && piece(other.index);
      if (neighbor && after?.id === neighbor.id && (after.shape !== neighbor.shape || Math.abs(after.x - neighbor.x) >= GRID_STEP / 2)) {
        fail(p.label, 'o toque mudou também a outra vaga');
      }
      if (moved) { proof.moved = before.id; break; }
    }
    if (proof.moved < 0 || proof.moved !== proof.rotated) fail(p.label, 'giro e movimento não confirmados na mesma peça pela TV');
  }

  // Comandos seguem pelos botões, nunca por /ws. A TV é somente observadora dos efeitos na física.
  const deadline = Date.now() + 210_000;
  await Promise.all(seats.map(async ({ p, index, proof }) => {
    const press = async (selector: string) => {
      if (over()) return false;
      try { await p.tap(selector); } catch (e) { if (over()) return false; throw e; }
      return true;
    };
    try {
      while (!over() && Date.now() < deadline) {
        if (proof.drops && p.character === 'tavio') await aim(arena, index, press, over);
        const body = activeBody(seatOf(arena, index));
        if (!body) break;
        if (!(await press('#pad-act button[data-action="hard"]'))) break;
        proof.drops++;
        await until(arena, `queda de ${p.label}`, () => over() || activeBody(seatOf(arena, index))?.id !== body.id, 15_000);
      }
    } catch (e) { fail(`${p.label} jogando`, e); }
    proof.speed = fastestActive(arena, index);
    if (!proof.drops || proof.speed <= HARD_MIN_MS) fail(p.label, 'a TV não viu a velocidade de SOLTAR');
  }));
  signal.throwIfAborted();
  await until(arena, 'resultado da rodada', () => resultsOf(arena), Math.max(1, deadline - Date.now()));
  const result = resultsOf(arena)!;
  const winner = result.rows.find((r) => r.matchIndex === result.winner);
  if (!winner || !players.some((p) => p.label === winner.name)) throw new Error('sem vencedor entre os aparelhos');
  const title = arena.page.locator('.results:not([hidden]) h1');
  await title.waitFor();
  const winners: Record<string, string> = { server: winner.name, arena: (await title.innerText()).trim() };
  report.winners = winners;
  if (winners.arena !== `${winner.name} venceu!`) fail('arena', 'vencedor diferente do servidor');
  save('arena-resultado', await arena.page.screenshot());
  await Promise.all(players.map(async (p) => {
    try {
      await p.element('#s-results:not([hidden]) #rows li.win');
      const win = await p.read<string>('return document.querySelector("#rows li.win").innerText.trim()');
      winners[p.label] = win;
      if (!win.startsWith(`${winner.name} `)) fail(p.label, 'vencedor diferente do servidor');
      save(`${p.label}-resultado`, await p.screenshot());
    } catch (e) { fail(`${p.label} resultado`, e); }
  }));
}

let browser: { close(): Promise<void> } | undefined;
let phones: Phone[] = [];
let timer: NodeJS.Timeout | undefined;
try {
  // Como no campo virtual, o Playwright é externo ao projeto e o caminho é escolhido em tempo de execução.
  const pw = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : 'playwright' as string);
  const local = await startLocal(expose);
  server = local.server;
  secrets.push(local.key);
  await waitForTunnel(local.base);
  const tv = await (pw.chromium ?? pw.default.chromium).launch({ args: SOFTWARE_GL });
  browser = tv;
  const page = await tv.newPage({ viewport: { width: 1280, height: 720 } });
  const arena = watch('arena', page);
  const qr = await readArenaQr(arena, local.base, local.key);
  if (qr.link.invite) secrets.push(qr.link.invite);
  report.qr = { cleared: qr.cleared, same: qr.same, keyCleared: qr.keyCleared, access: qr.link.access, version: qr.tvQr.version };
  if (!qr.cleared) throw new Error(`QR reprovado, nenhuma reserva: ${qr.link.problems.join('; ')}`);
  save('arena-qr', qr.tvPng);
  const farm = await prepareFarm();
  // A API não aceita timeout por reserva. Interromper antes de 15 min, com folga para Stop e a consulta final.
  timer = setTimeout(() => abort.abort(new Error('limite das reservas')), 12 * 60_000);
  phones = [new Phone('iPhone', 'tavio', farm, signal), new Phone('Android', 'hugo', farm, signal)];
  const joined = await Promise.all(phones.map(async (p) => {
    try { await joinRoom(p, qr.decoded, qr.code); return p; }
    catch (e) {
      fail(`${p.label} entrada`, e);
      try { save(`${p.label}-falha`, await p.screenshot()); } catch (error) { fail(`${p.label} foto`, error); }
      return null;
    }
  }));
  const players = joined.filter((p) => p !== null);
  if (players.length) await play(arena, players);
  signal.throwIfAborted();
} catch (e) {
  fail('campo', e);
} finally {
  clearTimeout(timer);
  await Promise.all([
    ...phones.map((p) => p.stop().catch((e) => fail(`${p.label} encerramento`, e))),
    stopChild(tunnel).catch((e) => fail('túnel', e)), stopChild(server).catch((e) => fail('servidor', e)),
    browser?.close().catch((e: Error) => fail('arena', e)),
  ]);
  report.devices = phones.map((p) => p.evidence);
  report.deviceMinutes = phones.every((p) => typeof p.evidence.deviceMinutes?.total === 'number')
    ? phones.reduce((sum, p) => sum + p.evidence.deviceMinutes!.total, 0) : null;
  report.verdict = failures.length ? 'REPROVADO' : 'APROVADO';
  const file = join(out, 'campo-device-farm.json');
  writeFileSync(file, JSON.stringify(report, (_key, value) => typeof value === 'string' ? scrub(value) : value, 2) + '\n', { mode: 0o600 });
  console.log(`${report.verdict}: ${file}`);
  process.exitCode = failures.length ? 1 : 0;
}
