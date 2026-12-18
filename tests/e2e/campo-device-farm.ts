// #42: o QR vem da TV local. Só os controles usam os aparelhos físicos, uma reserva medida por plataforma.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { on, once } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { APPIUM_DOC, Phone, prepareFarm, redactFarm } from './campo-appium.js';
import { SOFTWARE_GL, readArenaQr, readKeyFile, startLocal, watchArena, withShutdown } from './campo.js';
import { redact } from './qr.js';
import { GRID_STEP, HARD_MIN_MS, activeBody, aim, fastestActive, resultsOf, roomOf, seatOf, shapeKey, shapeOf, until, watch, type Screen } from './screens.js';

const parent = join(homedir(), '.local/state/omp/septower-1218/campo-device-farm');
mkdirSync(parent, { recursive: true, mode: 0o700 });
chmodSync(parent, 0o700);
const out = mkdtempSync(join(parent, 'rodada-'));
const secrets: string[] = [];
const scrub = (s: string) => secrets.reduce((text, value) => text.replaceAll(value, '<redacted>'), redactFarm(redact(s)));
const failures: string[] = [];
const screenshots: string[] = [];
const report: Record<string, unknown> = { ranAt: new Date().toISOString(), appiumDoc: APPIUM_DOC, screenshots, failures };
function fail(where: string, error: unknown) {
  const message = scrub(`${where}: ${String(error)}`);
  failures.push(message);
  console.error(message);
}
async function save(name: string, png: Buffer) {
  const path = join(out, `${name}.png`);
  await writeFile(path, png, { mode: 0o600 });
  screenshots.push(path);
}

const abort = new AbortController();
const { signal } = abort;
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
    if (base && log.includes('Registered tunnel connection')) return base;
  }
  throw new Error(`cloudflared terminou sem registrar o túnel: ${log.trim().split('\n').at(-1)}`);
}
async function stopChild(child?: ChildProcess) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  const exit = once(child, 'exit');
  child.kill('SIGTERM');
  const force = setTimeout(() => child.kill('SIGKILL'), 5000);
  try { await exit; } finally { clearTimeout(force); }
}

/** O registro da conexão no cloudflared não implica que o nome já exista no DNS dos dois aparelhos. */
async function verifyTunnel(base: string) {
  const exec = promisify(execFile);
  const host = new URL(base).hostname;
  const check = { cloudflareDNS: 0, googleDNS: 0, attempts: 0, consecutive: 0, health: '', seconds: 0 };
  report.tunnel = check;
  const start = Date.now();
  const limit = 180_000;
  const probeSignal = AbortSignal.any([signal, AbortSignal.timeout(limit)]);
  const resolves = async (resolver: string) => {
    const { stdout } = await exec('dig', ['+short', '+tries=1', '+time=3', host, `@${resolver}`], { signal: probeSignal });
    return stdout.trim().split(/\s+/).some((addr) => isIP(addr) !== 0);
  };
  do {
    check.attempts++;
    const [cf, google, health] = await Promise.all([
      resolves('1.1.1.1'), resolves('8.8.8.8'),
      exec('curl', ['-q', '-sS', '--max-time', '5', '-w', '\\n%{http_code}', `${base}/healthz`], { signal: probeSignal })
        .then(({ stdout }) => stdout.trim(), (e: Error & { code?: number }) => `curl: ${e.code ?? e.name}`),
    ]);
    if (cf) check.cloudflareDNS++;
    if (google) check.googleDNS++;
    check.health = health.split('\n').at(-1)!;
    check.seconds = (Date.now() - start) / 1000;
    check.consecutive = cf && google && /^ok\s+200$/.test(health) ? check.consecutive + 1 : 0;
    if (check.consecutive === 3) return;
    const delay = check.consecutive ? 1000 : 5000;
    if (Date.now() - start + delay + 5000 >= limit) break;
    await sleep(delay, undefined, { signal });
  } while (!probeSignal.aborted);
  throw new Error(`túnel sem DNS público ou sem três /healthz 200 consecutivos: ${JSON.stringify(check)}; nenhuma reserva`);
}

async function joinRoom(p: Phone, url: string, code: string) {
  await p.connect();
  await p.open(url);
  await p.element('#net', 'conectado');
  const prefilled = await p.read<boolean>(`
    const u = new URL(location.href);
    return !u.searchParams.has('j') && !u.searchParams.has('k') && document.querySelector('#room').value.toUpperCase() === arguments[0]`, code);
  if (!prefilled) throw new Error('sala incorreta ou credencial ainda na barra');
  await save(`${p.label}-entrar`, await p.screenshot());
  await p.enterName();
  await p.tap('#join button[type=submit]');
  await p.tap('#cards .card', p.character);
  await p.element('#cards .card.mine', p.character);
  await p.tap('#ready');
  await p.element('#ready.on');
  await save(`${p.label}-pronto`, await p.screenshot());
}

/** Isolar os toques: girar e mover têm que mudar o mesmo corpo ativo de quem tocou, e não o do vizinho. */
async function play(arena: Screen, players: Phone[]) {
  await until(arena, 'vagas prontas', () => players.every((p) => roomOf(arena)?.seats.some((s) =>
    s.connected && s.ready && !s.bot && s.name === p.label && s.character === p.character)), undefined, signal);
  await arena.page.click('.lobby button.big', { timeout: 15_000 });
  await until(arena, 'rodada iniciada', () => roomOf(arena)?.phase === 'playing', undefined, signal);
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
  }));
  // Alternar entre os aparelhos. Uma peça simétrica pode não mostrar giro: soltá-la antes de tentar outra.
  // Começar a observar a TV junto com o toque: a resposta do Appium pode chegar só depois do pouso.
  for (let attempt = 0; attempt < 4 && !over(); attempt++) {
    for (const { p, index, proof } of seats) {
      if (over() || (proof.rotated >= 0 && proof.moved === proof.rotated && proof.drops)) continue;
      const other = seats.find((s) => s.index !== index);
      const neighbor = other && piece(other.index);
      try {
        const before = await until(arena, `peça de ${p.label}`, () => piece(index), 3000, signal);
        const dir = before.x > 0 ? -1 : 1;
        const observe = (what: string, changed: (current: typeof before) => boolean) => until(arena, what, () => {
          const current = piece(index);
          if (over() || !current || current.id !== before.id) return 'fim';
          return changed(current) && 'sim';
        }, 3000, signal).then((r) => r === 'sim', () => false);
        const [moved, turned] = await Promise.all([
          observe('movimento', (now) => (now.x - before.x) * dir >= GRID_STEP / 2),
          observe('giro', (now) => now.shape !== before.shape),
          p.tapPad(`#pad-move button[data-action="${dir < 0 ? 'left' : 'right'}"]`,
            '#pad-act button[data-action="rotZn"]', '#pad-act button[data-action="hard"]'),
        ]);
        proof.drops++;
        if (moved) proof.moved = before.id;
        if (turned) proof.rotated = before.id;
        const after = other && piece(other.index);
        if (neighbor && after?.id === neighbor.id && (after.shape !== neighbor.shape || Math.abs(after.x - neighbor.x) >= GRID_STEP / 2)) {
          fail(p.label, 'o toque mudou também a outra vaga');
        }
      } catch (e) {
        if (!over()) fail(`${p.label} prova dos controles`, e);
      }
    }
  }
  // Capturar a tela só depois da prova: na primeira peça a latência da foto competia com a dos toques.
  if (!over()) await Promise.all(seats.map(async ({ p }) => save(`${p.label}-jogando`, await p.screenshot())));
  for (const { p, proof } of seats) {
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
        await until(arena, `queda de ${p.label}`, () => over() || activeBody(seatOf(arena, index))?.id !== body.id, 15_000, signal);
      }
    } catch (e) { fail(`${p.label} jogando`, e); }
    proof.speed = fastestActive(arena, index);
    if (!proof.drops || proof.speed <= HARD_MIN_MS) fail(p.label, 'a TV não viu a velocidade de SOLTAR');
  }));
  signal.throwIfAborted();
  await until(arena, 'resultado da rodada', () => resultsOf(arena), Math.min(60_000, Math.max(1, deadline - Date.now())), signal);
  const result = resultsOf(arena)!;
  const winner = result.rows.find((r) => r.matchIndex === result.winner);
  if (!winner || !players.some((p) => p.label === winner.name)) throw new Error('sem vencedor entre os aparelhos');
  const title = arena.page.locator('.results:not([hidden]) h1');
  await title.waitFor();
  const winners: Record<string, string> = { server: winner.name, arena: (await title.innerText()).trim() };
  report.winners = winners;
  if (winners.arena !== `${winner.name} venceu!`) fail('arena', 'vencedor diferente do servidor');
  await save('arena-resultado', await arena.page.screenshot());
  await Promise.all(players.map(async (p) => {
    try {
      await p.element('#s-results:not([hidden]) #rows li.win');
      const win = await p.read<string>('return document.querySelector("#rows li.win").innerText.trim()');
      winners[p.label] = win;
      if (!win.startsWith(`${winner.name} `)) fail(p.label, 'vencedor diferente do servidor');
      await save(`${p.label}-resultado`, await p.screenshot());
    } catch (e) { fail(`${p.label} resultado`, e); }
  }));
}

let browser: { close(options: { reason: string }): Promise<void> } | undefined;
let phones: Phone[] = [];
let timer: NodeJS.Timeout | undefined;
async function run() {
  // Como no campo virtual, o Playwright é externo ao projeto e o caminho é escolhido em tempo de execução.
  const pw = await import(process.env.PLAYWRIGHT ? pathToFileURL(process.env.PLAYWRIGHT).href : 'playwright' as string);
  const base = process.env.CAMPO_BASE?.replace(/\/+$/, '');
  const keyFile = process.env.CAMPO_ACCESS_KEY_FILE;
  let target: { base: string; key: string; loopback?: string };
  if (base || keyFile) {
    // Não aceitar a produção nem enviar uma chave a um domínio arbitrário.
    if (base !== 'https://septower-campo.fly.dev' || !keyFile) {
      throw new Error('Modo remoto exige CAMPO_BASE=https://septower-campo.fly.dev e CAMPO_ACCESS_KEY_FILE');
    }
    target = { base, key: readKeyFile(keyFile) };
    report.target = 'fly-temporário';
  } else {
    const local = await startLocal(expose);
    server = local.server;
    target = local;
    report.target = 'quick-tunnel';
  }
  secrets.push(target.key);
  await verifyTunnel(target.base);
  const tv = await (pw.chromium ?? pw.default.chromium).launch({
    args: SOFTWARE_GL, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
  });
  browser = tv;
  const { arena, qr } = await watchArena(signal, async () => {
    const page = await tv.newPage({ viewport: { width: 1280, height: 720 } });
    const arena = watch('arena', page);
    const qr = await readArenaQr(arena, target.loopback ?? target.base, target.key, target.base, signal);
    return { arena, qr };
  });
  if (qr.link.invite) secrets.push(qr.link.invite);
  report.qr = { cleared: qr.cleared, same: qr.same, keyCleared: qr.keyCleared, access: qr.link.access, version: qr.tvQr.version };
  if (!qr.cleared) throw new Error(`QR reprovado, nenhuma reserva: ${qr.link.problems.join('; ')}`);
  await save('arena-qr', qr.tvPng);
  signal.throwIfAborted();
  const farm = await prepareFarm();
  // A API não aceita timeout por reserva. Interromper antes de 15 min, com folga para Stop e a consulta final.
  timer = setTimeout(() => abort.abort(new Error('limite das reservas')), 12 * 60_000);
  phones = [new Phone('iPhone', 'tavio', farm, signal), new Phone('Android', 'hugo', farm, signal)];
  const joined = await Promise.all(phones.map(async (p) => {
    try { await joinRoom(p, qr.decoded, qr.code); return p; }
    catch (e) {
      fail(`${p.label} entrada`, e);
      try { await save(`${p.label}-falha`, await p.screenshot()); } catch (error) { fail(`${p.label} foto`, error); }
      return null;
    }
  }));
  const players = joined.filter((p) => p !== null);
  if (players.length) await watchArena(signal, () => play(arena, players));
  signal.throwIfAborted();
}

async function cleanup(receipts: AbortSignal) {
  clearTimeout(timer);
  await Promise.all([
    ...phones.map((p) => p.stop(receipts).catch((e) => fail(`${p.label} encerramento`, e))),
    stopChild(tunnel).catch((e) => fail('túnel', e)), stopChild(server).catch((e) => fail('servidor', e)),
    browser?.close({ reason: signal.aborted ? 'campo interrompido' : 'campo encerrado' }).catch((e: Error) => fail('arena', e)),
  ]);
  report.devices = phones.map((p) => p.evidence);
  report.deviceMinutes = phones.every((p) => p.evidence.status === 'COMPLETED' && typeof p.evidence.deviceMinutes?.total === 'number')
    ? phones.reduce((sum, p) => sum + Math.round(p.evidence.deviceMinutes!.total * 100), 0) / 100 : null;
  report.verdict = failures.length ? 'REPROVADO' : 'APROVADO';
  const file = join(out, 'campo-device-farm.json');
  writeFileSync(file, JSON.stringify(report, (_key, value) => typeof value === 'string' ? scrub(value) : value, 2) + '\n', { mode: 0o600 });
  console.log(`${report.verdict}: ${file}`);
  process.exitCode = failures.length ? 1 : 0;
}

await withShutdown(abort, () => run().catch((e) => fail('campo', e)), cleanup);
