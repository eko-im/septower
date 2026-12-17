// Campo virtual do #42: a TV mostra o QR, o script le o QR nos pixels do screenshot e abre o link em dois
// celulares emulados (WebKit com perfil de iPhone e Chromium com perfil de Android, cada um no seu processo
// e no seu contexto, com cookies e armazenamento proprios). Os dois entram pelo convite do QR, escolhem
// personagem, jogam uma RACE com toques nos botoes da tela, conferem o mesmo vencedor nas tres telas e voltam
// ao lobby para uma segunda rodada, que a TV inicia e encerra. Toda espera e por mensagem real do /ws ou por
// DOM (tests/e2e/screens.ts), nunca por relogio.
//
// Producao (CAMPO_BASE, padrao https://septower.fly.dev): sempre roda a sonda so de leitura (/healthz, portao
// da arena, do controle e do /ws, convite falso, build da landing); nenhuma sala e criada. A arena de producao
// so abre com a chave do time ou com login Google. Com CAMPO_ACCESS_KEY_FILE (arquivo 0600 com a chave; o
// valor nunca vai ao log nem ao JSON) a partida roda em producao, e so se a sonda passar inteira: senao o
// roteiro para antes de ler a chave e de abrir a arena. Sem ele, roda num servidor local configurado como
// producao: chave do time e login Google ligados, entao o QR leva o convite de sala `?j=`, como no Fly.
// O servidor local ouve so em 127.0.0.1 e morre no fim, com as salas.
//
// O link do QR so abre no simulador e nos celulares se todas as conferencias do QR passarem e ele levar so o
// convite `?j=`, nunca a chave `?k=`. Ate la nenhuma foto vai ao disco: o QR poderia mostrar a chave.
//
// Uso:
//   PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.js OUT=/tmp/campo npm run campo:virtual
// Precisa do Chromium e do WebKit do Playwright (`npx playwright install chromium webkit`).
// Sai com 1 e lista as falhas se algo nao bater; o veredito fica em $OUT/campo-virtual.json.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { platform, release, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import { matchRules } from '@septower/shared';
import type { ResultRow } from '@septower/shared/net';
import type { CharacterId } from '@septower/shared/view';
import { decodePng } from './png.js';
import { QUIET_ZONE_MODULES, checkJoinUrl, readQr, redact } from './qr.js';
import {
  GRID_STEP, HARD_MIN_MS, WAIT_MS, activeBody, aim, events, fastestActive, lastOf, resultsOf, roomOf, seatOf, selfOf, shapeKey, shapeOf, until,
  watch, type Screen,
} from './screens.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = resolve(process.env.OUT ?? join(tmpdir(), 'septower-campo-virtual'));
// 0700: os screenshots mostram o QR com o convite da sala; numa maquina compartilhada, so o dono le a pasta.
mkdirSync(out, { recursive: true, mode: 0o700 });
const pwPath = process.env.PLAYWRIGHT;
const pw = pwPath ? await import(pathToFileURL(pwPath).href) : await import('playwright' as string);
const { chromium, webkit, devices } = pw.chromium ? pw : pw.default;

const PROD = (process.env.CAMPO_BASE ?? 'https://septower.fly.dev').replace(/\/+$/, '');
const KEY_FILE = process.env.CAMPO_ACCESS_KEY_FILE;
/** Meta da RACE INTERN (rules.ts): a dificuldade mais curta, a mesma do ensaio de oito telas. */
const GOAL = matchRules('RACE', 'INTERN').goalHeight;
/** A RACE tem tempo-limite de 180 s (rules.ts); passou disto sem resultado, falha. */
const MATCH_MS = Number(process.env.CAMPO_MATCH_MS ?? 240_000);
/** 30 s, o teto padrao de acao do Playwright (o dos cliques do eight-screens.ts): numa maquina carregada um toque espera a tela voltar a desenhar. */
const TAP_MS = 30_000;
/** Teto para a TV mostrar o efeito de um toque de mover ou girar; passou disso, o toque nao prova nada. */
const EFFECT_MS = 3_000;
/** Toques por celular para provar mover e girar; toque sem efeito ou peca nova tenta de novo. */
const PROBE_TRIES = 4;
/** Os mesmos flags da TV e do eight-screens.ts: GL por software, sem depender da GPU do Mac. */
const SOFTWARE_GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
/** Tavio joga pela sombra do Copiloto (placementHint); o outro solta espalhando as pecas, como em eight-screens.ts. */
const COPILOT: CharacterId = 'tavio';
const MOVES = [0, -2, 2, -1, 1] as const;
const PICKS: [CharacterId, CharacterId] = [COPILOT, 'hugo'];

const t0 = Date.now();
const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
/** Valores a esconder, crus e codificados: a chave do time desta rodada (a de CAMPO_ACCESS_KEY_FILE ou a local) e o convite do QR. */
const secrets: string[] = [];
const addSecret = (v: string) => { if (v.length >= 8) secrets.push(v, encodeURIComponent(v)); };
/** Todo texto que sai (log, erro, JSON) passa por aqui: `j`, `k`, os cookies do portao e esses valores viram <redacted>. */
const scrub = (s: string) => secrets.reduce((t, x) => t.split(x).join('<redacted>'), redact(s));
const log = (s: string) => console.log(`[${elapsed()}] ${scrub(s)}`);
const failures: string[] = [];
/** Achados que nao reprovam o campo virtual, mas que uma camera ou um aparelho real pode sentir. */
const warnings: string[] = [];
const checks: { ok: boolean; what: string }[] = [];
const check = (ok: boolean, what: string) => {
  checks.push({ ok, what });
  if (!ok) failures.push(what);
  log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const shots: string[] = [];
/** Grava no disco um PNG ja capturado. */
function save(name: string, png: Buffer): Buffer {
  const path = join(out, name);
  writeFileSync(path, png);
  shots.push(path);
  return png;
}
async function shot(page: any, name: string): Promise<Buffer> {
  return save(name, await page.screenshot());
}
function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, fail) => { timer = setTimeout(() => fail(new Error(`${what} nao acabou em ${ms} ms`)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}
/** Parada de proposito (QR reprovado, sonda reprovada com a chave): vai ao veredito sem a pilha. */
class Halt extends Error {}

// ---- producao: sonda so de leitura (nenhuma sala criada) ----
interface HttpProbe { path: string; status: number; expected: number }
function wsStatus(url: string): Promise<number> {
  return new Promise((done) => {
    // Sem teto, um proxy que aceita a conexao e nunca responde ao upgrade prenderia o roteiro para sempre.
    const ws = new WebSocket(url, { handshakeTimeout: 45_000 });
    ws.on('unexpected-response', (_req, res) => { done(res.statusCode ?? 0); ws.terminate(); });
    ws.on('open', () => { done(101); ws.close(); });
    ws.on('error', () => done(0));
  });
}
const siteAssets = (html: string) => [...html.matchAll(/\/site-assets\/[\w.-]+\.(?:css|js)/g)].map((m) => m[0]).sort();
async function probeProduction(base: string) {
  const http: HttpProbe[] = [];
  const probe = async (path: string, expected: number) => {
    const r = await fetch(`${base}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(45_000) });
    http.push({ path, status: r.status, expected });
    return r;
  };
  // Primeiro pedido acorda a maquina parada do Fly (auto_stop); o resto ja chega quente.
  const healthzBody = (await (await probe('/healthz', 200)).text()).trim();
  const matchesBefore = await (await probe('/healthz/matches', 200)).json();
  const landing = await (await probe('/', 200)).text();
  const arenaHtml = await (await probe('/arena/', 401)).text();
  await probe('/play/', 401);
  // Convite que nao existe: o portao recusa sem perguntar ao Google.
  await probe(`/play/?j=${randomBytes(18).toString('base64url')}&room=ABCD`, 401);
  await probe('/auth/me', 204);
  const ws = await wsStatus(`${base.replace(/^http/, 'ws')}/ws`);
  const localSite = join(root, 'apps/site/dist/index.html');
  const remote = siteAssets(landing);
  const local = existsSync(localSite) ? siteAssets(readFileSync(localSite, 'utf8')) : null;
  return {
    base, http, healthzBody, matchesBefore,
    arenaOffersGoogle: /href="\/auth\/google\?next=/.test(arenaHtml),
    wsWithoutCredential: ws,
    landingAssets: remote,
    landingSameAsLocalBuild: local === null ? null : remote.length > 0 && JSON.stringify(remote) === JSON.stringify(local),
  };
}

// ---- servidor local configurado como producao (so sem a chave de producao) ----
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
async function startLocal(): Promise<{ base: string; key: string; server: ChildProcess }> {
  const port = await freePort();
  // *.localhost resolve para o proprio Mac (RFC 6761) e nao e "localhost": a arena mostra o QR, como com PUBLIC_URL publico.
  const base = `http://campo.localhost:${port}`;
  const key = randomBytes(24).toString('base64url');
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith('SEPTOWER_')) env[k] = v;
  Object.assign(env, {
    PORT: String(port), HOST: '127.0.0.1', PUBLIC_URL: base,
    SEPTOWER_ACCESS_KEY: key,
    // Login Google ligado como no Fly: o QR passa a levar o convite da sala, nunca a chave. Nada aqui fala com o Google.
    SEPTOWER_GOOGLE_CLIENT_ID: 'campo-virtual.apps.googleusercontent.com',
    SEPTOWER_GOOGLE_CLIENT_SECRET: randomBytes(24).toString('base64url'),
    SEPTOWER_SESSION_SECRET: randomBytes(32).toString('base64url'),
    SEPTOWER_GOOGLE_DOMAINS: '*',
  });
  const server = spawn(join(root, 'node_modules/.bin/tsx'), [join(root, 'apps/server/src/main.ts')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let serverLog = '';
  server.stderr!.on('data', (d: Buffer) => { serverLog += d.toString(); });
  await new Promise<void>((ok, fail) => {
    const timer = setTimeout(() => fail(new Error(`servidor local nao subiu em 30 s\n${serverLog}`)), 30_000);
    server.stdout!.on('data', (d: Buffer) => {
      serverLog += d.toString();
      if (/arena http:\/\/\S+\/arena\//.test(serverLog)) { clearTimeout(timer); ok(); }
    });
    server.on('exit', (code) => { clearTimeout(timer); fail(new Error(`servidor local saiu (${code})\n${serverLog}`)); });
  });
  return { base, key, server };
}

function readKeyFile(path: string): string {
  const mode = statSync(path).mode & 0o777;
  if (mode & 0o077) throw new Error(`CAMPO_ACCESS_KEY_FILE precisa de permissao 0600 (tem ${mode.toString(8)})`);
  const key = readFileSync(path, 'utf8').trim();
  if (!key) throw new Error('CAMPO_ACCESS_KEY_FILE vazio');
  return key;
}

/** Safari do iOS de verdade, no simulador: so com o Xcode completo. Sem ele, registra o motivo. */
async function iosSimulator(url: string): Promise<Record<string, unknown>> {
  const r = spawnSync('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'], { encoding: 'utf8' });
  if (r.error || r.status !== 0) return { available: false, reason: (r.stderr || String(r.error ?? 'xcrun simctl falhou')).trim().split('\n')[0] };
  const list: { devices: Record<string, { udid: string; state: string; name: string }[]> } = JSON.parse(r.stdout);
  const booted = Object.values(list.devices).flat().find((d) => d.state === 'Booted');
  if (!booted) return { available: true, opened: false, reason: 'nenhum simulador ligado (xcrun simctl boot <UDID>)' };
  const o = spawnSync('xcrun', ['simctl', 'openurl', booted.udid, url], { encoding: 'utf8' });
  if (o.status !== 0) return { available: true, device: booted.name, opened: false, reason: o.stderr.trim() };
  await sleep(8_000);
  const path = join(out, '02b-ios-simulator-safari.png');
  const s = spawnSync('xcrun', ['simctl', 'io', booted.udid, 'screenshot', path], { encoding: 'utf8' });
  if (s.status === 0) shots.push(path);
  return { available: true, device: booted.name, opened: true, screenshot: s.status === 0 ? path : null };
}

interface Phone extends Screen { label: string; character: CharacterId; ctx: any; engine: string; device: string; version: string }

/** Toque na tela do celular; o erro diz qual aparelho travou. */
async function tap(p: Phone, target: string | { tap(opts: { timeout: number }): Promise<unknown> }): Promise<void> {
  try {
    await (typeof target === 'string' ? p.page.locator(target) : target).tap({ timeout: TAP_MS });
  } catch (e) {
    throw new Error(`${p.label}: ${(e as Error).message}`);
  }
}

const git = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout.trim();
const report: Record<string, unknown> = {
  ranAt: new Date().toISOString(), sha: git('rev-parse', 'HEAD') || null, uncommittedChanges: git('status', '--porcelain').length > 0, goalM: GOAL,
  environment: {
    node: process.version, platform: platform(), release: release(),
    playwright: pwPath ? JSON.parse(readFileSync(join(dirname(pwPath), 'package.json'), 'utf8')).version : null,
  },
};
const target = KEY_FILE ? 'producao' : 'local-como-producao';
report.target = target;
report.where = {
  production: ['sonda so de leitura: /healthz, /healthz/matches, landing, portao de /arena/, /play/ e /ws, convite falso, /auth/me', ...(KEY_FILE ? ['partida inteira'] : [])],
  local: KEY_FILE ? [] : ['partida inteira: arena, QR, dois celulares, duas rodadas, num servidor local com chave do time e login Google ligados'],
};

let production: Awaited<ReturnType<typeof probeProduction>> | null = null;
try {
  production = await probeProduction(PROD);
  report.production = production;
  // Todo pedido da sonda tem um status esperado; qualquer desvio reprova, inclusive em / e /auth/me.
  for (const h of production.http) check(h.status === h.expected, `producao: ${h.path} responde ${h.status} (esperado ${h.expected})`);
  check(production.healthzBody === 'ok', `producao: /healthz diz "ok" (${PROD})`);
  check(typeof production.matchesBefore?.live === 'number', `producao: /healthz/matches traz as partidas em curso (${JSON.stringify(production.matchesBefore)})`);
  check(production.arenaOffersGoogle, 'producao: /arena/ sem credencial oferece Entrar com Google');
  check(production.wsWithoutCredential === 401, `producao: /ws sem cookie recusado (${production.wsWithoutCredential})`);
  log(`producao: landing igual ao build local: ${production.landingSameAsLocalBuild}; partidas em curso: ${JSON.stringify(production.matchesBefore)}`);
} catch (e) {
  failures.push(`sonda de producao: ${String(e)}`);
  report.production = { error: String(e) };
}
/** Algum pedido da sonda falhou, ou ela nem terminou: com a chave de producao, a partida nao roda. */
const preflightFailed = failures.length > 0;

let local: Awaited<ReturnType<typeof startLocal>> | null = null;
const browsers: any[] = [];
const screens: Screen[] = [];
/** O QR da TV passou todas as conferencias: so depois disso o link abre e alguma foto vai ao disco. */
let qrCleared = false;
/** A TV da sala testada: a ultima fase que ela viu decide a limpeza. */
let tested: Screen | null = null;
let exitCode = 0;
try {
  // Com a chave de producao, sonda reprovada para tudo antes de ler a chave e de abrir a arena.
  if (KEY_FILE && preflightFailed) throw new Halt('sonda de producao reprovada: a chave nao foi lida e a arena de producao nao abriu');
  const base = KEY_FILE ? PROD : (local = await startLocal()).base;
  const key = KEY_FILE ? readKeyFile(KEY_FILE) : local!.key;
  addSecret(key);
  report.server = { base, gate: KEY_FILE ? 'producao' : { accessKey: true, google: true, domains: '*' } };
  log(`alvo da partida: ${target} (${base})`);

  const tv = await chromium.launch({ args: SOFTWARE_GL });
  browsers.push(tv);
  // 1) TV: a anfitria abre a arena com a chave do time (?k= vira cookie e sai da barra).
  const arenaPage = await (await tv.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const arena = watch('arena', arenaPage);
  screens.push(arena);
  tested = arena;
  await arenaPage.goto(`${base}/arena/?k=${encodeURIComponent(key)}&engine=webgl&quality=low`);
  check(!new URL(arenaPage.url()).searchParams.has('k'), 'arena: a chave saiu da barra de endereco');
  await arenaPage.waitForSelector('.lobby .code:not(:empty)');
  const code = ((await arenaPage.textContent('.lobby .code')) ?? '').trim();
  const sel = (i: number) => arenaPage.locator('.lobby select').nth(i);
  await sel(2).selectOption('RACE');
  await sel(3).selectOption('INTERN');
  await until(arena, 'config RACE/INTERN sem bots', (m) => {
    const c = lastOf(m, 'room')?.state.config;
    return c?.mode === 'RACE' && c.difficulty === 'INTERN' && c.bots === 0;
  });
  await arenaPage.waitForFunction(() => {
    const q = document.querySelector<HTMLImageElement>('.lobby .qr');
    return !!q && !q.hidden && q.complete && q.naturalWidth > 0;
  });
  log(`sala ${code}`);

  // 2) QR pelos pixels: a tela inteira da TV (o que a camera ve) e o recorte do QR. Os PNG ficam na memoria ate o QR
  // passar: se o link levasse a chave do time, ela nao iria ao disco.
  const tvPng: Buffer = await arenaPage.screenshot();
  const cropPng: Buffer = await arenaPage.locator('.lobby .qr').screenshot();
  const tvQr = readQr(decodePng(tvPng));
  const cropQr = readQr(decodePng(cropPng));
  check(tvQr !== null, 'QR decodificado dos pixels da tela inteira da arena');
  if (!tvQr) throw new Halt('QR ilegivel no screenshot da arena: o link nao foi aberto');
  const decoded = tvQr.data;
  const link = checkJoinUrl(decoded, new URL(base).origin, code);
  // O convite tambem e segredo fora do link: no cookie septower_j e nos erros do Playwright.
  if (link.invite) addSecret(link.invite);
  const joinUrl = roomOf(arena)?.joinUrl;
  const printed = ((await arenaPage.textContent('.lobby .url')) ?? '').trim();
  const same = { crop: cropQr?.data === decoded, server: decoded === joinUrl, printed: printed === decoded };
  check(link.ok, `link do QR: /play/ da sala ${code}, so com o convite (?j=), sem a chave (?k=): ${decoded}${link.problems.length ? ` (${link.problems.join('; ')})` : ''}`);
  check(same.crop, 'recorte do QR decodifica no mesmo link');
  check(same.server, 'link do QR igual ao joinUrl que o servidor mandou a arena');
  check(same.printed, 'link escrito na TV igual ao do QR');
  // Aviso, nao falha: o leitor por pixels le mesmo sem margem; camera de celular pode nao ler.
  const quiet = Math.min(...Object.values(tvQr.quietZone));
  if (quiet < QUIET_ZONE_MODULES) warnings.push(`margem clara do QR na TV: ${quiet} modulo(s); o padrao pede ${QUIET_ZONE_MODULES} (${JSON.stringify(tvQr.quietZone)})`);
  report.qr = {
    decodedFrom: 'screenshot da tela inteira da arena', decodedUrl: decoded, version: tvQr.version, quietZoneModules: tvQr.quietZone,
    access: link.access, room: link.room, sameAsCrop: same.crop, sameAsServer: same.server, sameAsPrinted: same.printed,
  };
  // O link so abre no simulador e nos celulares se todas as conferencias do QR passaram.
  if (!link.ok || !same.crop || !same.server || !same.printed) throw new Halt('QR reprovado: o link nao foi aberto no simulador nem nos celulares');
  qrCleared = true;
  save('01-arena-lobby-qr.png', tvPng);
  save('02-qr-recorte.png', cropPng);
  report.iosSimulator = await iosSimulator(decoded);
  log(`simulador iOS: ${JSON.stringify(report.iosSimulator)}`);

  // 3) Dois celulares: cada um no seu motor, processo e contexto (cookies e localStorage separados), abrem o link do QR.
  const specs = [
    { label: 'iPhone', browser: await webkit.launch(), device: 'iPhone 15', engine: 'webkit' },
    { label: 'Android', browser: await chromium.launch({ args: SOFTWARE_GL }), device: 'Pixel 7', engine: 'chromium' },
  ];
  const phones: Phone[] = [];
  for (const [i, s] of specs.entries()) {
    browsers.push(s.browser);
    const ctx = await s.browser.newContext({ ...devices[s.device] });
    // Conta o tipo de cada pointerdown: os toques do roteiro precisam chegar como 'touch', nao como mouse.
    await ctx.addInitScript(`(() => {
      const w = window; w.__campoPointer = {};
      addEventListener('pointerdown', (e) => { w.__campoPointer[e.pointerType] = (w.__campoPointer[e.pointerType] || 0) + 1; }, true);
    })();`);
    const page = await ctx.newPage();
    const phone: Phone = Object.assign(watch(s.label, page), { label: s.label, character: PICKS[i]!, ctx, engine: s.engine, device: s.device, version: s.browser.version() });
    phones.push(phone);
    screens.push(phone);
  }
  await Promise.all(phones.map(async (p) => {
    await p.page.goto(decoded);
    await p.page.waitForFunction(() => document.getElementById('net')?.textContent === 'conectado');
    check(!new URL(p.page.url()).searchParams.has('j'), `${p.label}: o convite saiu da barra de endereco`);
    const prefilled = ((await p.page.inputValue('#room')) as string).toUpperCase();
    check(prefilled === code, `${p.label}: sala ${code} ja preenchida pelo link do QR (${prefilled})`);
    await shot(p.page, `03-${p.label.toLowerCase()}-entrar.png`);
    await p.page.locator('#name').fill(p.label);
    await tap(p, '#join button[type=submit]');
    await p.page.waitForSelector('#s-pick:not([hidden])');
  }));
  for (const p of phones) {
    const names: string[] = (await p.ctx.cookies()).map((c: { name: string }) => c.name);
    check(names.includes('septower_j') && !names.includes('septower_k') && !names.some((n) => n.endsWith('septower_s')),
      `${p.label}: entrou so com o convite da sala, sem chave nem conta Google (cookies: ${names.join(', ')})`);
    // O erro do Playwright traz o call log com os cabecalhos do pedido, inclusive o cookie do convite: so a 1a linha sai.
    const arenaStatus: number | string = await p.ctx.request.get(`${base}/arena/`, { maxRedirects: 0 })
      .then((r: { status(): number }) => r.status(), (e: Error) => `erro: ${e.message.split('\n')[0]}`);
    check(arenaStatus === 401, `${p.label}: o convite do QR nao abre a arena (${arenaStatus})`);
  }
  log('2 celulares na tela de escolha');

  // 4) Escolha em serie: o personagem do primeiro fica travado no segundo.
  const cardOf = (page: any, id: CharacterId) => page.locator('#cards .card', { hasText: new RegExp(`^${id}`, 'i') });
  const [first, second] = phones as [Phone, Phone];
  await tap(first, cardOf(first.page, first.character));
  await first.page.waitForSelector('#cards .card.mine');
  const locked = await second.page.waitForFunction((id: string) => [...document.querySelectorAll<HTMLButtonElement>('#cards .card:disabled')]
    .some((b) => b.textContent?.toLowerCase().startsWith(id)), first.character, { timeout: WAIT_MS }).then(() => true, () => false);
  check(locked, `${second.label}: ${first.character} travado depois da escolha do ${first.label}`);
  await tap(second, cardOf(second.page, second.character));
  await second.page.waitForSelector('#cards .card.mine');
  for (const p of phones) await shot(p.page, `04-${p.label.toLowerCase()}-escolha.png`);
  for (const p of phones) {
    await tap(p, '#ready');
    await p.page.waitForSelector('#ready.on');
  }
  const lobbyRoom = await until(arena, '2 prontos na arena', (m) => {
    const r = lastOf(m, 'room')?.state;
    return r && r.seats.length === 2 && r.seats.every((s) => s.ready && s.connected) ? r : undefined;
  });
  check(new Set(lobbyRoom.seats.map((s) => s.character)).size === 2, `2 personagens distintos: ${lobbyRoom.seats.map((s) => `${s.name}=${s.character}`).join(', ')}`);
  await arenaPage.locator('.lobby .pready', { hasText: 'pronto' }).nth(1).waitFor();
  await shot(arenaPage, '05-arena-lobby-prontos.png');

  // 5) Rodada 1: a TV inicia; um celular de cada vez prova mover e girar, depois cada um move, gira e solta pelos
  // botoes, ate a meta ou o tempo-limite.
  const startAt = Date.now();
  await arenaPage.click('.lobby button.big');
  await Promise.all(phones.map((p) => p.page.waitForSelector('#s-play:not([hidden])')));
  const playing = await until(arena, 'fase playing', (m) => (lastOf(m, 'room')?.state.phase === 'playing' ? lastOf(m, 'room')!.state : undefined));
  const matchOf = new Map<CharacterId, number>(playing.seats.map((s) => [s.character!, s.matchIndex!]));
  log(`rodada 1 comecou: ${[...matchOf].map(([c, i]) => `${c}=${i}`).join(' ')}`);
  /** Fim da espera da rodada 1 (meta, tempo-limite da RACE ou teto do roteiro): os celulares param de tocar. */
  let stopped = false;
  const over = () => stopped || roomOf(arena)?.phase === 'results';
  async function press(p: Phone, selector: string): Promise<boolean> {
    if (over()) return false;
    try {
      await tap(p, selector);
      return true;
    } catch (e) {
      // A partida pode acabar entre a leitura do estado e o toque: o botao some com a tela de resultado.
      if (over()) return false;
      throw e;
    }
  }
  type Probe = { tries: number; seen: boolean; otherSeatMoved: boolean; piece?: number };
  /** Prova de cada celular: um toque de girar e um de mover que a TV mostrou na mesma peca ativa da vaga dele. */
  const proof = new Map(phones.map((p): [Phone, Record<'rotate' | 'move', Probe>] => [p, {
    rotate: { tries: 0, seen: false, otherSeatMoved: false }, move: { tries: 0, seen: false, otherSeatMoved: false },
  }]));
  /** Peca ativa da vaga, como a TV a ve: corpo, x local a faixa e forma. */
  function pieceOf(seat: number): { id: number; x: number; shape: string } | undefined {
    const b = activeBody(seatOf(arena, seat));
    const cells = b && shapeOf(arena, b.id);
    return b && cells ? { id: b.id, x: b.pos.x, shape: shapeKey(cells) } : undefined;
  }
  /**
   * Um celular de cada vez toca girar e depois mover (para o centro da faixa) enquanto o outro espera: a mudanca na
   * vaga de quem tocou so pode vir do toque dele. Vale o mesmo corpo ativo com outra forma, ou andado meio passo para
   * o lado tocado, em EFFECT_MS; corpo novo, fim da partida ou nada nao provam, e o celular toca de novo. O par vale
   * na MESMA peca: se a peca girada pousa antes de o mover aparecer, o par recomeca na peca seguinte. A outra vaga
   * nao pode mudar no mesmo toque.
   */
  async function probes(): Promise<void> {
    for (const p of phones) {
      const me = matchOf.get(p.character)!;
      const other = matchOf.get(phones.find((q) => q !== p)!.character)!;
      const pair = proof.get(p)!;
      while (!(pair.rotate.seen && pair.move.seen) && !over()) {
        const kind = pair.rotate.seen ? 'move' : 'rotate';
        const rec = pair[kind];
        if (rec.tries >= PROBE_TRIES) break;
        const before = pieceOf(me);
        if (!before) {
          await until(arena, `peca ativa de ${p.label}`, () => over() || pieceOf(me));
          continue;
        }
        if (kind === 'move' && before.id !== pair.rotate.piece) {
          // A peca girada ja pousou: o giro dela nao prova o mover da proxima.
          pair.rotate.seen = false;
          pair.rotate.piece = undefined;
          continue;
        }
        const theirs = pieceOf(other);
        const dir = before.x > 0 ? -1 : 1;
        rec.tries++;
        if (!(await press(p, kind === 'rotate' ? '#pad-act button[data-action="rotZn"]' : `#pad-move button[data-action="${dir < 0 ? 'left' : 'right'}"]`))) return;
        rec.seen = await until(arena, `efeito do toque de ${p.label}`, () => {
          const now = pieceOf(me);
          if (over() || !now || now.id !== before.id) return 'nao';
          return (kind === 'move' ? (now.x - before.x) * dir >= GRID_STEP / 2 : now.shape !== before.shape) && 'sim';
        }, EFFECT_MS).then((r) => r === 'sim', () => false);
        if (rec.seen) rec.piece = before.id;
        const after = pieceOf(other);
        if (theirs && after?.id === theirs.id && (Math.abs(after.x - theirs.x) >= GRID_STEP / 2 || after.shape !== theirs.shape)) rec.otherSeatMoved = true;
      }
    }
  }
  async function play(p: Phone): Promise<{ drops: number; misses: number }> {
    const me = matchOf.get(p.character)!;
    let drops = 0;
    let misses = 0;
    while (!over()) {
      const self = selfOf(p);
      if (!self || !activeBody(seatOf(arena, me)) || self.finished || self.height >= GOAL) {
        // Sem peca, ou segurando a torre acima da meta: espera estado novo (ou o fim, visto na arena).
        const n = p.msgs.length;
        await until(arena, `estado novo de ${p.label}`, () => p.msgs.length > n || over()).catch(() => undefined);
        continue;
      }
      if (p.character === COPILOT) {
        const r = await aim(arena, me, (s) => press(p, s), over);
        if (r === 'over') break;
        if (r === 'missed') misses++;
      } else {
        const mv = MOVES[drops % MOVES.length]!;
        if (drops % 2 === 1 && !(await press(p, '#pad-act button[data-action="rotZn"]'))) break;
        let moved = true;
        for (let k = 0; k < Math.abs(mv) && moved; k++) moved = await press(p, `#pad-move button[data-action="${mv < 0 ? 'left' : 'right'}"]`);
        if (!moved) break;
      }
      const mark = arena.msgs.length;
      if (!(await press(p, '#pad-act button[data-action="hard"]'))) break;
      drops++;
      await until(arena, `pouso de ${p.label}`, () => over() || events(arena, mark).some((e) => (e.type === 'land' || e.type === 'lost') && e.from === me))
        .catch((e) => { if (!over()) throw e; });
    }
    return { drops, misses };
  }
  // Fotos no meio da rodada, sem segurar o jogo; falha de foto nao derruba o veredito.
  const midShots = (async () => {
    await until(arena, '4 pousos', () => over() || events(arena).filter((e) => e.type === 'land').length >= 4, MATCH_MS);
    if (over()) return;
    await shot(arenaPage, '06-arena-partida.png');
    for (const p of phones) await shot(p.page, `07-${p.label.toLowerCase()}-jogando.png`);
  })().catch((e) => log(`fotos do meio da rodada: ${e}`));
  // No teto do roteiro, os lacos param antes das fotos de falha e do fechamento dos navegadores.
  // A prova de mover e girar abre a rodada, dentro do mesmo teto; depois os dois jogam ao mesmo tempo.
  const played = await withTimeout(probes().then(() => Promise.all(phones.map((p) => play(p)))), MATCH_MS, 'rodada 1')
    .finally(() => { stopped = true; });
  await midShots;
  const matchSeconds = (Date.now() - startAt) / 1000;
  log(`rodada 1 acabou em ${matchSeconds.toFixed(1)} s; solturas: ${played.map((d) => d.drops).join(',')}`);
  for (const p of phones) {
    const me = matchOf.get(p.character)!;
    const v = fastestActive(arena, me);
    check(v > HARD_MIN_MS, `${p.label}: o SOLTAR tocado no celular chegou ao jogo (peca a ${v.toFixed(1)} m/s > ${HARD_MIN_MS})`);
    for (const [kind, what] of [['rotate', 'girar girou'], ['move', 'mover andou']] as const) {
      const r = proof.get(p)![kind];
      check(r.seen && !r.otherSeatMoved,
        `${p.label}: um toque de ${what} a mesma peca ativa da vaga ${me} na TV, sem mexer na outra vaga (${r.tries} toque(s)${r.otherSeatMoved ? '; a outra vaga mudou junto' : ''})`);
    }
    const pair = proof.get(p)!;
    check(pair.rotate.piece !== undefined && pair.rotate.piece === pair.move.piece,
      `${p.label}: girar e mover provados na mesma peca (corpo ${pair.rotate.piece ?? '-'} e ${pair.move.piece ?? '-'})`);
  }

  // 6) Mesmo vencedor nas tres telas.
  await arenaPage.waitForSelector('.results:not([hidden]) h1');
  await shot(arenaPage, '08-arena-resultado.png');
  const title = ((await arenaPage.textContent('.results h1')) ?? '').trim();
  const res = resultsOf(arena)!;
  const winnerRow: ResultRow | undefined = res.rows.find((r) => r.matchIndex === res.winner);
  check(res.winner !== null && !!winnerRow, `ha vencedor: ${winnerRow?.name} (${winnerRow?.character}, ${winnerRow?.height} m, ${winnerRow?.finished ? 'chegou a meta' : 'tempo-limite'})`);
  check(!!winnerRow && title === `${winnerRow.name} venceu!`, `titulo da arena bate com o vencedor: "${title}"`);
  const sameWinnerOn: string[] = ['arena'];
  for (const p of phones) {
    await p.page.waitForSelector('#s-results:not([hidden]) #rows li.win');
    const win = ((await p.page.textContent('#rows li.win')) ?? '').trim();
    const ok = resultsOf(p)?.winner === res.winner && !!winnerRow && win.startsWith(`${winnerRow.name} `);
    check(ok, `${p.label}: mesmo vencedor (${win})`);
    if (ok) sameWinnerOn.push(p.label);
    await shot(p.page, `09-${p.label.toLowerCase()}-resultado.png`);
  }
  const touches: Record<string, Record<string, number>> = {};
  for (const p of phones) {
    const counts: Record<string, number> = await p.page.evaluate('window.__campoPointer');
    touches[p.label] = counts;
    check((counts.touch ?? 0) > 0 && !counts.mouse, `${p.label}: os toques chegaram ao controle como touch (${JSON.stringify(counts)})`);
  }
  // Rodada 1 no JSON antes da rodada 2: se a segunda falhar, a primeira continua como evidencia.
  report.phones = phones.map((p, i) => ({
    label: p.label, engine: p.engine, browserVersion: p.version, device: p.device, userAgent: devices[p.device].userAgent,
    viewport: devices[p.device].viewport, isMobile: devices[p.device].isMobile, hasTouch: devices[p.device].hasTouch,
    character: p.character, matchIndex: matchOf.get(p.character), pointerdown: touches[p.label],
    drops: played[i]!.drops, copilotMisses: played[i]!.misses, proof: proof.get(p),
  }));
  report.round1 = { seconds: matchSeconds, winner: winnerRow, endedBy: winnerRow?.finished ? 'meta' : 'tempo-limite', sameWinnerOn, rows: res.rows };

  // 7) Rodada 2: a anfitria volta ao lobby, os dois ficam prontos de novo, a TV inicia e encerra.
  await arenaPage.click('.results button.big');
  await until(arena, 'volta ao lobby', () => roomOf(arena)?.phase === 'lobby');
  await Promise.all(phones.map((p) => p.page.waitForSelector('#s-pick:not([hidden])')));
  for (const p of phones) {
    await tap(p, '#ready');
    await p.page.waitForSelector('#ready.on');
  }
  await until(arena, '2 prontos para a rodada 2', () => roomOf(arena)?.seats.every((s) => s.ready));
  await arenaPage.click('.lobby button.big');
  await until(arena, 'rodada 2 em jogo', () => roomOf(arena)?.phase === 'playing');
  const round2 = (await Promise.all(phones.map((p) => p.page.waitForSelector('#s-play:not([hidden])').then(() => true, () => false)))).every(Boolean);
  await shot(arenaPage, '10-arena-rodada2.png');
  await arenaPage.click('.end-match');
  await until(arena, 'fim da rodada 2', () => roomOf(arena)?.phase === 'results');
  check(round2, 'rodada 2: os dois celulares voltaram a jogar na mesma sala, e a TV encerrou');

  for (const s of screens) check(s.errors.length === 0, `${s.name}: sem erro de console/pagina${s.errors.length ? ` (${s.errors.join(' | ')})` : ''}`);
  report.round2 = { started: round2, endedByHost: roomOf(arena)?.phase === 'results' };
} catch (e) {
  failures.push(e instanceof Halt ? e.message : String((e as Error).stack ?? e));
  for (const s of screens) if (s.errors.length) failures.push(`${s.name}: ${s.errors.join(' | ')}`);
  // Antes de o QR passar, a TV pode mostrar a chave do time no QR: nenhuma foto de falha vai ao disco.
  if (!qrCleared && screens.length) log('sem fotos de falha: o QR da TV ainda nao tinha passado');
  for (const s of qrCleared ? screens : []) {
    const path = join(out, `falha-${s.name.toLowerCase()}.png`);
    // Tela que nem fotografa tambem e evidencia: fica registrada, nao engolida.
    await s.page.screenshot({ path, timeout: 15_000 }).then(() => shots.push(path),
      (e: Error) => failures.push(`${s.name}: sem screenshot de falha (${e.message.split('\n')[0]})`));
  }
} finally {
  for (const b of browsers) await b.close().catch(() => undefined);
  local?.server.kill('SIGTERM');
}

// Producao depois do teste, nos dois modos: /healthz/matches responde 200 com `live` numerico. Rede fora, corpo que nao
// e JSON (pagina de erro do proxy durante um deploy), null ou sem `live` reprovam, sem derrubar o veredito.
const after: { status: number; body: unknown } = await fetch(`${PROD}/healthz/matches`, { redirect: 'manual', signal: AbortSignal.timeout(45_000) })
  .then(async (r) => ({ status: r.status, body: await r.json().catch((e: Error) => ({ invalidJson: String(e) })) }),
    (e: Error) => ({ status: 0, body: { error: String(e) } }));
report.productionAfter = after;
const liveAfter = (after.body as { live?: unknown } | null)?.live;
check(after.status === 200 && typeof liveAfter === 'number', `producao depois: /healthz/matches responde ${after.status} com as partidas em curso (${JSON.stringify(after.body)})`);
// A contagem global de partidas em curso e so telemetria: outras salas mudam o numero. A limpeza se decide pela sala
// testada, na ultima fase que a TV viu: sem partida em jogo nem episodio de serie para comecar sozinho (Room.live).
// Com a chave, a sala de producao some sozinha 10 min depois do ultimo socket (roomIdleMs); fechar na hora pede sessao
// Google de admin. Sem a chave, a sala morre com o servidor local.
const testedRoom = tested && roomOf(tested);
report.testedRoom = testedRoom ? { code: testedRoom.code, phase: testedRoom.phase, series: testedRoom.series ?? null } : null;
if (testedRoom) {
  const inPlay = testedRoom.phase === 'playing' || typeof testedRoom.series?.nextInSeconds === 'number';
  check(!inPlay, `${target}: a sala testada ${testedRoom.code} terminou sem partida em jogo (fase ${testedRoom.phase})`);
}
report.notProven = [
  'camera de celular lendo o QR na tela da TV: o QR foi lido dos pixels do screenshot',
  'toque fisico e tela real: os toques sao eventos touch do Playwright',
  'Safari e Chrome de celular de verdade: WebKit e Chromium do Playwright com perfil de aparelho',
  'hardware de celular, bateria, rede movel e o Wi-Fi da sala',
  'pessoas: se entenderam os controles e se jogariam de novo',
];
report.screenshots = shots;
report.warnings = warnings;
for (const w of warnings) log(`AVISO ${w}`);
report.checks = checks;
report.failures = failures;
report.verdict = failures.length ? 'REPROVADO' : 'APROVADO';
writeFileSync(join(out, 'campo-virtual.json'), `${JSON.stringify(report, (_k, v: unknown) => (typeof v === 'string' ? scrub(v) : v), 2)}\n`);
log(`veredito ${report.verdict}: ${join(out, 'campo-virtual.json')}`);
if (failures.length) {
  console.error(scrub(`\ncampo virtual: ${failures.length} falha(s) em ${elapsed()}\n${failures.join('\n')}`));
  exitCode = 1;
} else log('campo virtual: ok');
process.exit(exitCode);
