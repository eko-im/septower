// E2E de 8 telas: servidor real (processo `apps/server/src/main.ts`) + 1 arena + 7 celulares em Chromium.
// Uma partida RACE inteira ate o resultado: entrar pelo codigo da sala, 7 personagens diferentes, mover,
// girar, soltar, 1 magia light e 1 dark. Sem servidor falso e sem espera por relogio: toda espera e
// por DOM ou por mensagem real do /ws (lida pelo Playwright em page.on('websocket')).
// Uso (depois de `npm run build`):
//   PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.js OUT=/tmp/e2e npx tsx tests/e2e/eight-screens.ts
// Sai com 1 e lista as falhas se algo nao bater.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { matchRules } from '@septower/shared';
import type { ResultRow, RoomState, SelfSnapshot, ServerMsg } from '@septower/shared/net';
import type { Cell, CharacterId, GameEvent, SeatSnapshot } from '@septower/shared/view';

const root = fileURLToPath(new URL('../../', import.meta.url));
const out = resolve(process.env.OUT ?? join(tmpdir(), 'septower-e2e'));
mkdirSync(out, { recursive: true });
const pwPath = process.env.PLAYWRIGHT;
const pw = pwPath ? await import(pathToFileURL(pwPath).href) : await import('playwright' as string);
const { chromium, devices } = pw.chromium ? pw : pw.default;

/** Meta da RACE INTERN: a de verdade (rules.ts matchRules; 7 m desde a R37). E2E_GOAL troca via SEPTOWER_DEV_GOAL_HEIGHT, so para depurar. */
const GOAL = Number(process.env.E2E_GOAL ?? matchRules('RACE', 'INTERN').goalHeight);
const MATCH_SEED = process.env.E2E_SEED ?? '42';
/** Quem não precisa mais carregar evita empilhar perto da meta até ambas as magias saírem. */
const HOLD_BACK_M = 6;
/** Teto de cada espera por estado. Passou disso, e falha (nunca "segue assim mesmo"). */
const WAIT_MS = Number(process.env.E2E_WAIT_MS ?? 60_000);
// Partida no CI (log "partida acabou em"), #64: antes, 16 runs verdes de 29,9 a 257,1 s e 1 estouro dos 360 s;
// com o Copiloto do Emilson e a espera que acorda pelo fim, 45,2 / 48,4 / 60,9 s (3 runs do PR #70).
// 360 s ficam como estao (ordem do review do #63), sem estourar os 12 min do job.
const MATCH_MS = Number(process.env.E2E_MATCH_MS ?? 360_000);
/** PHYSICS.tickHz (o "." de @septower/shared carrega o Rapier; aqui so tipos). */
const TICK_HZ = 120;
/** Queda acima disto so com SOLTAR (hardDropSpeed 30 m/s; a mais rapida sem ele: 2 x 1,15 x 1,25 x 3 soft = 8,6). */
const HARD_MIN_MS = 15;
/** Peca "nova" para a prova do SOLTAR: mais de 3 m acima da torre (nasce a spawnClearance = 6 m). A 30 m/s sao ~12 ticks de queda. */
const FRESH_M = 3;
// Quem lanca o que: Rogerio light (linha-guia na propria torre), Nelcael dark (CORS no alvo).
const LIGHT: CharacterId = 'rogerio';
const DARK: CharacterId = 'nelcael';
const TARGET: CharacterId = 'lauma';
// Emilson joga pela sombra do Copiloto Heuristico (placementHint) depois das magias: a torre dele cresce
// sem desperdicio e fecha a RACE. Os outros 6 soltam as cegas, o que fazia a partida durar de 24 a 315 s (#64).
const COPILOT: CharacterId = 'emilson';
const PICKS: CharacterId[] = [LIGHT, DARK, TARGET, COPILOT, 'frederico', 'pablo', 'aurelio'];
/** PHYSICS.gridStep: um toque de lado anda 0,5 m. */
const GRID_STEP = 0.5;
const shapeKey = (cells: readonly Cell[]) => cells.map((c) => c.join(',')).sort().join(';');

const t0 = Date.now();
const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const log = (s: string) => console.log(`[${elapsed()}] ${s}`);
const failures: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) failures.push(what); log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };

// ---- servidor real, processo separado ----
const server = spawn(join(root, 'node_modules/.bin/tsx'), [join(root, 'apps/server/src/main.ts')], {
  cwd: root,
  env: { ...process.env, PORT: '0', HOST: '127.0.0.1', PUBLIC_URL: 'http://127.0.0.1', SEPTOWER_DEV_MATCH_SEED: MATCH_SEED, ...(process.env.E2E_GOAL ? { SEPTOWER_DEV_GOAL_HEIGHT: process.env.E2E_GOAL } : {}) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stderr.on('data', (d: Buffer) => { serverLog += d.toString(); });
const base = await new Promise<string>((ok, fail) => {
  const timer = setTimeout(() => fail(new Error(`servidor nao subiu em 30 s\n${serverLog}`)), 30_000);
  server.stdout.on('data', (d: Buffer) => {
    serverLog += d.toString();
    const m = /arena (http:\/\/[^/\s]+)\/arena\//.exec(serverLog);
    if (m) { clearTimeout(timer); ok(m[1]!.replace('localhost', '127.0.0.1')); }
  });
  server.on('exit', (code) => { clearTimeout(timer); fail(new Error(`servidor saiu (${code})\n${serverLog}`)); });
});
log(`servidor em ${base}`);

// ---- paginas ----
interface Screen {
  name: string;
  page: any;
  errors: string[];
  /** Mensagens do servidor, na ordem, so desta pagina. */
  msgs: ServerMsg[];
  /** Acorda quem espera por mensagem nova. */
  waiters: Set<() => void>;
}

function watch(name: string, page: any): Screen {
  const s: Screen = { name, page, errors: [], msgs: [], waiters: new Set() };
  page.on('pageerror', (e: Error) => s.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m: any) => { if (m.type() === 'error') s.errors.push(`console: ${m.text()}`); });
  page.on('websocket', (ws: any) => {
    ws.on('framereceived', (f: { payload: string | Buffer }) => {
      s.msgs.push(JSON.parse(String(f.payload)) as ServerMsg);
      for (const w of s.waiters) w();
    });
  });
  return s;
}

/** Espera ate `pred` valer sobre as mensagens recebidas (checa a cada mensagem nova). */
function until<T>(s: Screen, what: string, pred: (msgs: ServerMsg[]) => T | undefined | null | false, ms = WAIT_MS): Promise<T> {
  return new Promise((ok, fail) => {
    const tryIt = () => {
      const v = pred(s.msgs);
      if (v) { s.waiters.delete(tryIt); clearTimeout(timer); ok(v); }
    };
    const timer = setTimeout(() => { s.waiters.delete(tryIt); fail(new Error(`${s.name}: ${what} nao aconteceu em ${ms} ms`)); }, ms);
    s.waiters.add(tryIt);
    tryIt();
  });
}

const lastOf = <K extends ServerMsg['t']>(msgs: ServerMsg[], t: K): Extract<ServerMsg, { t: K }> | undefined => {
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i]!.t === t) return msgs[i] as Extract<ServerMsg, { t: K }>;
  return undefined;
};
const roomOf = (s: Screen): RoomState | undefined => lastOf(s.msgs, 'room')?.state;
const selfOf = (s: Screen): SelfSnapshot | undefined => lastOf(s.msgs, 'self')?.seat;
const resultsOf = (s: Screen) => lastOf(s.msgs, 'results');
/** Eventos de jogo que a arena recebeu, com o indice da mensagem (para "depois de X"). */
function events(arena: Screen, from = 0): GameEvent[] {
  const evs: GameEvent[] = [];
  for (let i = from; i < arena.msgs.length; i++) {
    const m = arena.msgs[i]!;
    if (m.t === 'snapshot') evs.push(...m.snap.events);
  }
  return evs;
}
function activeBody(s: SeatSnapshot | undefined) {
  if (!s || s.eliminated || s.finished) return undefined;
  return s.bodies.at(s.effects.some((e) => e.id === 'bridge') ? -2 : -1);
}

/**
 * Queda mais rapida (m/s) da peca ativa da vaga `seat` na partida, vista nos snapshots da arena.
 * A peca ativa e o ultimo corpo da vaga (a ponte de Pablo, se houver, vem depois dela) e cai em
 * velocidade fixa (cinematica): so o SOLTAR passa de HARD_MIN_MS. Bloco solto caindo no abismo nao conta.
 */
function fastestActive(arena: Screen, seat: number): number {
  let prev: { tick: number; id: number; y: number } | undefined;
  let max = 0;
  for (const m of arena.msgs) {
    if (m.t !== 'snapshot') continue;
    const b = activeBody(m.snap.seats.find((x) => x.index === seat));
    if (!b) { prev = undefined; continue; }
    if (prev && prev.id === b.id && m.snap.tick > prev.tick) max = Math.max(max, ((prev.y - b.pos.y) / (m.snap.tick - prev.tick)) * TICK_HZ);
    prev = { tick: m.snap.tick, id: b.id, y: b.pos.y };
  }
  return max;
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const screens: Screen[] = [];
let exitCode = 0;
try {
  // 1) Arena cria a sala.
  // 1280x720 (TV HD): o Iniciar com 7 jogadores tem de caber (corrigido no #19).
  const arenaCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  // Diagnostico do HUD do raio: quando a arena recebeu o hit e os quadros longos (relogio da propria pagina).
  // Em texto: o tsx (esbuild) poe __name() em funcao nomeada, e isso nao existe na pagina.
  await arenaCtx.addInitScript(`(() => {
    const w = window;
    w.__hitAt = []; w.__longFrames = [];
    const WS = window.WebSocket;
    w.WebSocket = class extends WS {
      constructor(...a) {
        super(...a);
        this.addEventListener('message', (m) => { if (typeof m.data === 'string' && m.data.includes('"type":"hit"')) w.__hitAt.push(Math.round(performance.now())); });
      }
    };
    let last = 0;
    const tick = (t) => { if (last && t - last > 1000) w.__longFrames.push([Math.round(last), Math.round(t - last)]); last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  })();`);
  const arenaPage = await arenaCtx.newPage();
  const arena = watch('arena', arenaPage);
  screens.push(arena);
  await arenaPage.goto(`${base}/arena/?engine=webgl&quality=low`);
  await arenaPage.waitForSelector('.lobby .code:not(:empty)');
  const code = (await arenaPage.textContent('.lobby .code')) as string;
  log(`sala ${code}`);
  // Config pelo lobby da arena (host): tema Vek, RACE, INTERN, 0 bots. Espera o servidor confirmar.
  const sel = (i: number) => arenaPage.locator('.lobby select').nth(i);
  await sel(0).selectOption('vek');
  await until(arena, 'tema vek', (m) => lastOf(m, 'room')?.state.config.theme === 'vek');
  await sel(2).selectOption('RACE');
  await sel(3).selectOption('INTERN');
  await until(arena, 'config RACE/INTERN', (m) => {
    const c = lastOf(m, 'room')?.state.config;
    return c?.mode === 'RACE' && c.difficulty === 'INTERN' && c.bots === 0;
  });

  // 2) 7 celulares, cada um em contexto proprio (a seatToken fica no localStorage de cada aparelho).
  const phones: (Screen & { character: CharacterId })[] = [];
  await Promise.all(PICKS.map(async (character, i) => {
    const ctx = await browser.newContext({ ...devices['Pixel 7'] });
    const page = await ctx.newPage();
    const s = Object.assign(watch(`play${i + 1}:${character}`, page), { character });
    phones[i] = s;
    // Entra digitando o codigo (como quem le na TV), nao pelo ?room= do QR.
    await page.goto(`${base}/play/`);
    await page.waitForFunction(() => document.getElementById('net')?.textContent === 'conectado');
    await page.fill('#room', code.toLowerCase());
    await page.fill('#name', `P${i + 1}`);
    await page.click('#join button[type=submit]');
    await page.waitForSelector('#s-pick:not([hidden])');
  }));
  screens.push(...phones);
  log('7 celulares na tela de escolha');

  // 3) Escolha: em serie, para provar que o personagem ja escolhido fica travado nos outros.
  const cardOf = (page: any, id: CharacterId) => page.locator('#cards .card', { hasText: new RegExp(`^${id}`, 'i') });
  for (const p of phones) {
    await cardOf(p.page, p.character).click();
    await p.page.waitForSelector('#cards .card.mine');
  }
  for (const p of phones) {
    const taken = await p.page.waitForFunction(() => document.querySelectorAll('#cards .card:disabled').length === 6, null, { timeout: WAIT_MS })
      .then(() => true, () => false);
    check(taken, `${p.name}: 6 cartas travadas (escolhidas pelos outros)`);
    await p.page.click('#ready');
    await p.page.waitForSelector('#ready.on');
  }
  const lobbyRoom = await until(arena, '7 prontos na arena', (m) => {
    const r = lastOf(m, 'room')?.state;
    return r && r.seats.length === 7 && r.seats.every((s) => s.ready) ? r : undefined;
  });
  const chars = new Set(lobbyRoom.seats.map((s) => s.character));
  check(chars.size === 7 && PICKS.every((c) => chars.has(c)), `7 personagens distintos: ${[...chars].join(',')}`);
  await arenaPage.locator('.lobby .pready', { hasText: 'pronto' }).nth(6).waitFor();
  await arenaPage.screenshot({ path: join(out, 'arena-lobby.png') });

  // 4) Iniciar.
  const startAt = Date.now();
  await arenaPage.click('.lobby button.big');
  await Promise.all(phones.map((p) => p.page.waitForSelector('#s-play:not([hidden])')));
  const playing = await until(arena, 'fase playing', (m) => (lastOf(m, 'room')?.state.phase === 'playing' ? lastOf(m, 'room')!.state : undefined));
  const matchOf = new Map<CharacterId, number>(playing.seats.map((s) => [s.character!, s.matchIndex!]));
  log(`partida comecou: ${[...matchOf].map(([c, i]) => `${c}=${i}`).join(' ')}`);

  // Canvas WebGL desenhando: contexto webgl2 e cubos na cena (stats do Babylon, nao do DOM).
  await arenaPage.waitForFunction(() => (window as any).__arena.stats().cubes > 0, null, { timeout: WAIT_MS, polling: 100 });
  const gl = await arenaPage.evaluate(() => {
    const c = document.getElementById('view') as HTMLCanvasElement;
    const st = (window as any).__arena.stats();
    return { engine: st.engine, drawCalls: st.drawCalls, cubes: st.cubes, w: c.width, h: c.height, webgl2: !!c.getContext('webgl2') };
  });
  check(gl.engine === 'webgl2' && gl.webgl2 && gl.drawCalls > 0 && gl.w > 0, `arena WebGL2 desenha: ${JSON.stringify(gl)}`);
  await arenaPage.screenshot({ path: join(out, 'arena-match.png') });

  // Vigias de magia, ligados antes de qualquer lance.
  // HUD: observa o destaque na vaga visivel do alvo, sem confundir raio com escudo. No swiftshader do CI
  // um quadro pode levar mais que os 1,6 s do destaque; o observador nao perde o quadro que o mostrou.
  const targetHitTexts = await arenaPage.evaluateHandle((targetCharacter: string) => {
    const seen: string[] = [];
    new MutationObserver(() => {
      for (const seat of document.querySelectorAll('.hud .seat.hit')) {
        if (!seat.checkVisibility() || seat.querySelector('.char')?.textContent?.toLowerCase() !== targetCharacter) continue;
        const text = seat.querySelector('.hitby')?.textContent;
        if (text && text !== seen.at(-1)) seen.push(text);
      }
    }).observe(document.querySelector('.hud')!, { subtree: true, childList: true, characterData: true, attributes: true });
    return seen;
  }, TARGET);
  const hitOnArena = arenaPage.waitForFunction((seen: string[]) => seen.includes('⚡ Nelcael'),
    targetHitTexts, { timeout: MATCH_MS, polling: 250 }).then(() => true, () => false);
  const target = phones.find((p) => p.character === TARGET)!;
  const lightPhone = phones.find((p) => p.character === LIGHT)!;
  const corsOnTarget = target.page.waitForSelector('#status [data-lock="cors"]', { timeout: MATCH_MS }).then(() => true, () => false);
  const laserOnCaster = lightPhone.page.waitForSelector('#status [data-effect="laser"]', { timeout: MATCH_MS }).then(() => true, () => false);

  // 5) Jogar: cada celular move, gira e solta pelos botoes da tela, e espera o pouso (ou a perda) da
  // propria peca na arena antes da proxima. Quem lanca solta rapido para carregar a magia primeiro;
  // quem passou da meta para de jogar e segura a torre (a vitoria pede 3 s parada acima da meta).
  const over = () => roomOf(arena)?.phase === 'results';
  const cast = { light: false, dark: false };
  // Desvio da peca, em toques de lado: espalha as pecas pelas 4 colunas do pedestal em vez de empilhar no meio.
  const moves = [0, -2, 2, -1, 1] as const;
  async function tap(page: any, selector: string): Promise<void> {
    const box = await page.locator(selector).boundingBox({ timeout: WAIT_MS });
    if (!box) throw new Error(`${selector} sem caixa na tela`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.up();
  }
  // Parar de apertar SOLTAR não pausa a gravidade. Quem já não precisa de carga pode
  // descartar uma peça usando o mesmo botão direcional do jogador, até vê-la sair do pedestal.
  async function steerOff(p: Screen, seat: number): Promise<boolean> {
    const active = () => activeBody(lastOf(arena.msgs, 'snapshot')?.snap.seats.find((s) => s.index === seat));
    const first = active();
    if (!first) {
      const n = arena.msgs.length;
      await until(arena, `novo estado para ${p.name}`, (msgs) => msgs.length > n || over());
      return false;
    }
    if (over()) return false;
    if (Math.abs(first.pos.x) >= 5) return true;
    const side = first.pos.x < 0 ? 'left' : 'right';
    const key = p.page.locator(`#pad-move button[data-action="${side}"]`);
    const box = await key.boundingBox({ timeout: WAIT_MS });
    if (!box) { if (over()) return false; throw Error(`${p.name}: botão ${side} não visível`); }
    await p.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.page.mouse.down();
    try {
      await until(arena, `movimento de ${p.name} fora do pedestal`, () => {
        const b = active();
        return over() || (cast.light && cast.dark) || !b || b.id !== first.id || Math.abs(b.pos.x) >= 5;
      });
    } finally { await p.page.mouse.up(); }
    const b = active();
    return !!b && b.id === first.id && Math.abs(b.pos.x) >= 5;
  }

  /** Forma atual (celulas giradas) do corpo `id`, pela ultima mensagem `shapes` da arena. */
  function shapeOf(id: number): readonly Cell[] | undefined {
    for (let i = arena.msgs.length - 1; i >= 0; i--) {
      const m = arena.msgs[i]!;
      if (m.t === 'shapes') { const s = m.shapes.find((x) => x.id === id); if (s) return s.cells; }
    }
    return undefined;
  }
  /**
   * Gira e anda a peca ativa ate o encaixe do Copiloto Heuristico (placementHint, so na vaga do Emilson),
   * pelos mesmos botoes do celular; cada toque espera a arena mostrar o efeito. Sem dica (ou toque
   * recusado 24 vezes), solta onde esta, como o PlacerBot do servidor. false = a partida acabou.
   */
  let aimMiss = 0;
  async function aim(p: Screen, seat: number, press: (sel: string) => Promise<boolean>): Promise<boolean> {
    for (let step = 0; step < 24; step++) {
      if (over()) return false;
      const s = lastOf(arena.msgs, 'snapshot')?.snap.seats.find((x) => x.index === seat);
      const b = activeBody(s);
      const hint = s?.placementHint;
      const cells = b && shapeOf(b.id);
      if (!b || !hint || !cells) return true;
      const dx = Math.round((hint.x - b.pos.x) / GRID_STEP);
      const turn = shapeKey(cells) !== shapeKey(hint.cells);
      if (!turn && dx === 0) return true;
      const before = `${b.id}|${shapeKey(cells)}|${Math.round(b.pos.x / GRID_STEP)}`;
      if (!(await press(turn ? '#pad-act button[data-action="rotZn"]' : `#pad-move button[data-action="${dx < 0 ? 'left' : 'right'}"]`))) return false;
      // Toque recusado (parede, recarga de 8 ticks) em 1 s: solta onde esta, como o PlacerBot. Esperar mais
      // deixava a peca cair sozinha fora do encaixe e a torre do Emilson desabava (#64).
      const took = await until(arena, `efeito do toque de ${p.name}`, () => {
        const nb = activeBody(lastOf(arena.msgs, 'snapshot')?.snap.seats.find((x) => x.index === seat));
        const nc = nb && shapeOf(nb.id);
        return over() || !nb || !nc || `${nb.id}|${shapeKey(nc)}|${Math.round(nb.pos.x / GRID_STEP)}` !== before;
      }, 1_000).then(() => true, () => false);
      if (!took) { aimMiss++; return true; }
    }
    return true;
  }

  async function play(p: (typeof phones)[number]): Promise<number> {
    const me = matchOf.get(p.character)!;
    const caster = p.character === LIGHT || p.character === DARK;
    let drops = 0;
    // A partida pode acabar entre a leitura do estado e o toque: o botao some com a tela de resultado.
    const press = (sel: string) => Promise.race([
      p.page.click(sel).then(() => true),
      p.page.waitForSelector('#s-results:not([hidden])', { timeout: WAIT_MS }).then(() => false),
    ]);
    // Prova do SOLTAR (fastestActive), #33: a primeira soltura de cada celular sai logo na primeira peca,
    // antes de qualquer magia e longe da meta. Depois disso o jogo descarta o SOLTAR de proposito:
    // sob CORS (Nelcael dark) metade dos ticks ignora input (run local: a Lauma soltou no tick 416, 1 tick
    // par dentro do CORS, e a peca 9 seguiu a 1,6 m/s), e na contagem da meta a peca fica parada no alto.
    // Com a meta de 7 m (R37) a partida dura 9 a 19 s e a primeira soltura caia nessas janelas (#64 a #33).
    await until(arena, `peca nova de ${p.name}`, () => {
      const s = lastOf(arena.msgs, 'snapshot')?.snap.seats.find((x) => x.index === me);
      const b = activeBody(s);
      return over() || (!!b && !!s && b.pos.y - s.height > FRESH_M);
    }, WAIT_MS).catch((e) => { if (!over()) throw e; });
    if (!over()) {
      const mark = arena.msgs.length;
      if (await press('#pad-act button[data-action="hard"]')) {
        drops++;
        await until(arena, `pouso de ${p.name}`, (m) => over() || events(arena, mark).some((e) => (e.type === 'land' || e.type === 'lost') && e.from === me), WAIT_MS)
          .catch((e) => { if (!over()) throw e; });
      }
    }
    while (!over()) {
      const self = selfOf(p);
      const tick = lastOf(arena.msgs, 'snapshot')?.snap.tick ?? 0;
      if (self && self.magic.charge >= 1 && p.character === LIGHT && !cast.light) {
        const mark = arena.msgs.length;
        const sent = () => events(arena, mark).some((e) => e.type === 'cast' && e.side === 'light' && e.from === me);
        if (!(await press('#magic-light:not(:disabled)'))) break;
        await until(arena, `cast light de ${p.name}`, () => sent() || over());
        if (!sent()) break;
        cast.light = true;
        log(`${p.name}: magia light confirmada pela arena`);
      }
      if (self && self.magic.charge >= 1 && p.character === DARK && !cast.dark) {
        const mark = arena.msgs.length;
        const sent = () => events(arena, mark).some((e) => e.type === 'cast' && e.side === 'dark' && e.from === me);
        // Faça o toque no alvo e espere a confirmação da arena, não só o fechamento do seletor.
        for (let tries = 0; !sent(); tries++) {
          if (tries === 10) throw new Error(`${p.name}: magia dark nao saiu em 10 toques`);
          if (over()) break;
          if (await p.page.locator('#picker').isHidden() && !(await press('#magic-dark:not(:disabled)'))) break;
          await tap(p.page, `#picker-list button[data-target="${matchOf.get(TARGET)}"]`).catch(() => undefined);
          await until(arena, 'cast dark', sent, 3_000).catch(() => undefined);
        }
        if (!sent()) break;
        cast.dark = true;
        log(`${p.name}: magia dark em ${TARGET}`);
      }
      const locked = self && (self.lockedTicks > 0 || self.effects.some((e) => e.id === 'cors' || e.id === 'status-modal'));
      const spellsDone = cast.light && cast.dark;
      const needsCharge = caster && !(p.character === LIGHT ? cast.light : cast.dark);
      if (!self || self.finished || locked || (spellsDone && self.height >= GOAL)) {
        // Nada a fazer agora: espera a proxima mensagem de estado desta vaga.
        const n = p.msgs.length;
        // Acorda tambem pelo fim da partida (visto na arena): depois do resultado esta vaga pode nao
        // receber mais nada, e esperar so por ela segurava a saida por WAIT_MS inteiro (#64).
        await until(arena, `estado novo de ${p.name}`, () => p.msgs.length > n || over(), WAIT_MS).catch(() => undefined);
        continue;
      }
      if (!spellsDone && !needsCharge && self.height >= GOAL - HOLD_BACK_M) {
        if (!(await steerOff(p, me))) continue;
      } else if (p.character === COPILOT && spellsDone) {
        // Emilson segue a sombra do Copiloto e solta sem o ritmo de 2 s: e quem fecha a partida.
        if (!(await aim(p, me, press))) break;
        log(`${p.name}: copiloto, torre ${self.height.toFixed(1)} m, toques recusados ${aimMiss}`);
      } else {
        // Os lançadores continuam conquistando a carga por pousos; o antigo holdBack os parava
        // já a 6 m. Depois da prova de magia, todos voltam a disputar a meta real no ritmo normal.
        if (!needsCharge) await until(arena, 'ticks', (m) => (lastOf(m, 'snapshot')?.snap.tick ?? 0) >= tick + 240 || over(), WAIT_MS);
        if (over()) break;
        const mv = moves[drops % moves.length]!;
        if (drops % 2 === 1 && !(await press('#pad-act button[data-action="rotZn"]'))) break;
        let moved = true;
        for (let k = 0; k < Math.abs(mv) && moved; k++) moved = await press(`#pad-move button[data-action="${mv < 0 ? 'left' : 'right'}"]`);
        if (!moved) break;
      }
      const mark = arena.msgs.length;
      if (!(await press('#pad-act button[data-action="hard"]'))) break;
      drops++;
      // Pouso ou perda desta peca, visto pela arena; ou o fim da partida.
      await until(arena, `pouso de ${p.name}`, (m) => over() || events(arena, mark).some((e) => (e.type === 'land' || e.type === 'lost') && e.from === me), WAIT_MS)
        .catch((e) => { if (!over()) throw e; });
    }
    return drops;
  }
  const drops = await Promise.race([
    Promise.all(phones.map((p) => play(p))),
    new Promise<never>((_, fail) => setTimeout(() => fail(new Error(`partida nao acabou em ${MATCH_MS} ms`)), MATCH_MS)),
  ]);
  const matchMs = Date.now() - startAt;
  // Prova de que o SOLTAR de cada celular chegou ao jogo: sem ele as pecas caem sozinhas e a partida acaba igual.
  for (const p of phones) {
    const v = fastestActive(arena, matchOf.get(p.character)!);
    check(v > HARD_MIN_MS, `${p.name}: SOLTAR chegou ao jogo (peca ativa a ${v.toFixed(1)} m/s > ${HARD_MIN_MS})`);
  }
  log(`partida acabou em ${(matchMs / 1000).toFixed(1)} s; solturas por celular: ${drops.join(',')}`);

  // 6) Magia vista na arena (evento e HUD) e no celular alvo.
  // Os vigias ja estao ligados desde o inicio; depois do fim da partida, cada um tem 10 s para resolver.
  const settle = (w: Promise<boolean>) => Promise.race([w, new Promise<boolean>((ok) => setTimeout(() => ok(false), 10_000))]);
  const evs = events(arena);
  const light = evs.find((e) => e.type === 'cast' && e.side === 'light' && e.from === matchOf.get(LIGHT));
  const dark = evs.find((e) => e.type === 'hit' && e.side === 'dark' && e.from === matchOf.get(DARK) && e.to === matchOf.get(TARGET));
  check(!!light, `arena recebeu cast light de ${LIGHT}`);
  check(cast.dark, `arena recebeu cast dark de ${DARK}`);
  check(!!dark, `arena recebeu hit dark de ${DARK} em ${TARGET}`);
  const frames = await arenaPage.evaluate(() => { const m = (window as any).__arena.meter; return { fps: m.fps(600), p95Ms: m.p95(600) }; });
  log(`arena durante a partida: ${frames.fps.toFixed(1)} fps, p95 ${frames.p95Ms.toFixed(0)} ms por quadro`);
  const hudHit = await settle(hitOnArena);
  check(hudHit, 'HUD da arena mostrou o raio de Nelcael na vaga alvo');
  if (!hudHit && dark) {
    // Diagnostico: o que mais aconteceu na vaga alvo nos 1,6 s do destaque (um flash de perda troca o do raio).
    const near = evs.filter((e) => (e.from === dark.to || e.to === dark.to) && e.tick >= dark.tick && e.tick <= dark.tick + 192);
    log(`vaga alvo depois do hit (tick ${dark.tick}): ${near.map((e) => `${e.type}@+${e.tick - dark.tick}`).join(' ')}; HUD do alvo viu: ${JSON.stringify(await targetHitTexts.jsonValue())}`);
    const t = await arenaPage.evaluate(() => ({ hitAt: (window as any).__hitAt, longFrames: (window as any).__longFrames }));
    log(`arena: hit recebido em ${JSON.stringify(t.hitAt)} ms; quadros > 1 s [inicio, duracao]: ${JSON.stringify(t.longFrames)}`);
  }
  check(await settle(corsOnTarget), `celular de ${TARGET} mostrou a trava CORS`);
  check(await settle(laserOnCaster), `celular de ${LIGHT} mostrou a linha-guia (light)`);

  // 7) Resultado igual nas 8 telas.
  await arenaPage.waitForSelector('.results:not([hidden]) h1');
  await arenaPage.screenshot({ path: join(out, 'arena-results.png') });
  const title = (await arenaPage.textContent('.results h1')) ?? '';
  const res = resultsOf(arena)!;
  check(res.winner !== null, `ha vencedor: ${res.winner} (${title})`);
  const winnerRow = res.rows.find((r: ResultRow) => r.matchIndex === res.winner);
  check(winnerRow?.finished === true && winnerRow.height >= GOAL, `vencedor terminou a RACE acima da meta de ${GOAL} m: ${winnerRow?.height} m`);
  check(!!winnerRow && title === `${winnerRow.name} venceu!`, `titulo da arena bate com o vencedor: "${title}"`);
  const expectedNames = JSON.stringify(phones.map((_, i) => `P${i + 1}`));
  const arenaNames = await arenaPage.locator('.results tr td:nth-child(2):visible').allInnerTexts();
  check(JSON.stringify(arenaNames.sort()) === expectedNames, `arena: placar mostra os sete jogadores (${arenaNames.join(', ')})`);
  const arenaSeats = JSON.stringify(roomOf(arena)!.seats);
  const scoreboards: Record<string, string[]> = { arena: arenaNames };
  for (const p of phones) {
    await p.page.waitForSelector('#s-results:not([hidden]) #rows li.win');
    const win = await p.page.textContent('#rows li.win');
    const r = resultsOf(p);
    check(r?.winner === res.winner && !!win?.startsWith(`${winnerRow?.name} `), `${p.name}: mesmo vencedor (${win})`);
    check(JSON.stringify(roomOf(p)?.seats) === arenaSeats, `${p.name}: mesma lista de vagas que a arena`);
    const rows: string[] = await p.page.locator('#rows li:visible').allInnerTexts();
    const names = rows.map((row) => row.split(' - ', 1)[0]!).sort();
    scoreboards[p.name] = names;
    check(JSON.stringify(names) === expectedNames, `${p.name}: placar mostra os sete jogadores (${names.join(', ')})`);
    await p.page.screenshot({ path: join(out, `${p.name.replace(':', '-')}-results.png`) });
  }

  for (const s of screens) check(s.errors.length === 0, `${s.name}: sem erro de console/pagina${s.errors.length ? ` (${s.errors.join(' | ')})` : ''}`);
  writeFileSync(join(out, 'e2e-8screens.json'), JSON.stringify({
    goal: GOAL, seed: Number(MATCH_SEED), matchSeconds: matchMs / 1000, totalSeconds: (Date.now() - t0) / 1000, drops, winner: winnerRow,
    scoreboards,
    spellEvidence: [LIGHT, DARK].map((character) => {
      const me = matchOf.get(character)!;
      return { character, lands: evs.filter((e) => e.from === me && e.type === 'land').length,
        charges: evs.filter((e) => e.from === me && e.type === 'charge').length,
        casts: evs.filter((e) => e.from === me && e.type === 'cast').map((e) => e.side) };
    }),
    rows: res.rows, gl, frames, events: Object.fromEntries(['cast', 'hit', 'blocked', 'land', 'lost', 'charge'].map((t) => [t, evs.filter((e) => e.type === t).length])),
  }, null, 2));
} catch (e) {
  failures.push(String((e as Error).stack ?? e));
  for (const s of screens) if (s.errors.length) failures.push(`${s.name}: ${s.errors.join(' | ')}`);
  for (const s of screens) await s.page.screenshot({ path: join(out, `fail-${s.name.replace(':', '-')}.png`) }).catch(() => undefined);
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
if (failures.length) {
  console.error(`\ne2e 8 telas: ${failures.length} falha(s) em ${elapsed()}\n${failures.join('\n')}`);
  exitCode = 1;
} else log('e2e 8 telas: ok');
process.exit(exitCode);
