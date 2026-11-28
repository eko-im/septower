// Teste de tela do controle: Chromium headless em viewport de celular, servidor falso via routeWebSocket.
// Falha (exit 1) se uma tela, trava ou efeito nao aparecer; grava um PNG por cena.
// Uso (depois de `npm run build -w @septower/controller`):
//   PLAYWRIGHT=/caminho/node_modules/playwright/index.js OUT=/tmp/shots node apps/controller/scripts/screens.mjs
// O Playwright nao e dependencia do repo (o lockfile tem outro dono neste round): aponte PLAYWRIGHT para uma instalacao local.
import { mkdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pw = await import(process.env.PLAYWRIGHT ?? 'playwright');
const { chromium, devices } = pw.chromium ? pw : pw.default;
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const out = resolve(process.env.OUT ?? 'screens');
mkdirSync(out, { recursive: true });
const ORIGIN = 'http://septower.test';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const TOKEN = 'tok_aaaaaaaaaaaaaaaaaaaaaa';

const seat = (index, extra = {}) => ({ index, name: `p${index}`, character: null, ready: false, connected: true, bot: false, matchIndex: null, ...extra });
const room = (extra = {}) => ({
  code: 'KXQT', phase: 'lobby', joinUrl: `${ORIGIN}/play/?room=KXQT`,
  config: { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 0 },
  seats: [seat(0, { name: 'Ana' }), seat(1, { name: 'Bia', character: 'lauma' })], ...extra,
});
const selfSnap = (extra = {}) => ({
  index: 0, character: 'suleiman', lives: null, lostBlocks: 0, height: 4.5, queue: ['I', 'T', 'L'], holds: ['O'],
  finished: false, eliminated: false, lockedTicks: 0, effects: [], ...extra,
});

const failures = [];
const check = (ok, what) => { if (!ok) failures.push(what); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };

const browser = await chromium.launch();

/** Uma pagina com servidor falso. `onClient(msg, server)` responde ao que o controle manda. */
async function open(name, { landscape = false, onClient = () => {}, query = '?room=KXQT' } = {}) {
  const dev = devices['Pixel 7'];
  const ctx = await browser.newContext({ ...dev, ...(landscape ? { viewport: { width: 839, height: 412 } } : {}) });
  const sent = [];
  let server = null;
  await ctx.route(`${ORIGIN}/play/**`, (r) => {
    const p = new URL(r.request().url()).pathname.slice('/play/'.length) || 'index.html';
    const file = join(dist, p);
    r.fulfill({ body: readFileSync(file), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
  });
  await ctx.routeWebSocket(`ws://septower.test/ws`, (ws) => {
    server = ws;
    ws.onMessage((m) => { const msg = JSON.parse(String(m)); sent.push(msg); onClient(msg, ws); });
  });
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/play/${query}`);
  await page.waitForFunction(() => document.getElementById('net')?.textContent === 'conectado');
  const push = (m) => server.send(JSON.stringify(m));
  const shot = async (file) => { await page.screenshot({ path: join(out, file) }); console.log(`     -> ${join(out, file)}`); };
  return { ctx, page, sent, push, shot };
}

/** Visivel de verdade: tem caixa, opacidade e cor diferente do fundo. */
const visible = (page, sel) => page.locator(sel).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const bg = getComputedStyle(document.body).backgroundColor;
  return r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5 && cs.color !== bg;
}).catch(() => false);

// 1. Entrar: sala vem da URL; server_full aparece como texto.
{
  const s = await open('join', { onClient: (m, ws) => { if (m.t === 'join') ws.send(JSON.stringify({ t: 'error', code: 'server_full' })); } });
  check(await s.page.locator('#room').inputValue() === 'KXQT', 'join: sala lida de ?room=');
  await s.shot('1-join.png');
  await s.page.fill('#name', 'Ana');
  await s.page.click('button[type=submit]');
  await s.page.waitForFunction(() => document.getElementById('join-msg')?.textContent !== '');
  check((await s.page.textContent('#join-msg')).includes('lotado'), 'join: server_full mostra "servidor lotado"');
  check(await visible(s.page, '#join-msg'), 'join: aviso visivel');
  await s.shot('1b-join-server-full.png');
  await s.ctx.close();
}

// 2. Escolher: 10 personagens, Lauma tomada; reload retoma a mesma vaga pela seatToken.
{
  const reply = (m, ws) => {
    if (m.t === 'join' || m.t === 'resume') {
      ws.send(JSON.stringify({ t: 'seat', index: 0, seatToken: TOKEN }));
      ws.send(JSON.stringify({ t: 'room', state: room() }));
    }
  };
  const s = await open('pick', { onClient: reply });
  await s.page.fill('#name', 'Ana');
  await s.page.click('button[type=submit]');
  await s.page.waitForSelector('#s-pick:not([hidden])');
  check(await s.page.locator('.card').count() === 10, 'pick: 10 cartas');
  check(await s.page.locator('.card', { hasText: 'Lauma' }).isDisabled(), 'pick: Lauma tomada e desligada');
  check(await s.page.locator('#ready').isDisabled(), 'pick: pronto desligado sem personagem');
  await s.shot('2-pick.png');
  await s.page.reload();
  await s.page.waitForSelector('#s-pick:not([hidden])');
  const resume = s.sent.find((m) => m.t === 'resume');
  check(resume?.seatToken === TOKEN, 'reload: manda resume com a mesma seatToken');
  check(!s.sent.slice(s.sent.indexOf(resume)).some((m) => m.t === 'join'), 'reload: nao pede vaga nova');
  await s.ctx.close();
}

/** Abre direto na tela de jogo. */
async function play(name, { difficulty = 'PLENO', self = selfSnap(), landscape = false } = {}) {
  const s = await open(name, { landscape, onClient: (m, ws) => {
    if (m.t !== 'join') return;
    ws.send(JSON.stringify({ t: 'seat', index: 0, seatToken: TOKEN }));
    ws.send(JSON.stringify({ t: 'room', state: room({ phase: 'playing', config: { ...room().config, difficulty }, seats: [seat(0, { name: 'Ana', character: self.character, matchIndex: 0 })] }) }));
    ws.send(JSON.stringify({ t: 'self', tick: 1200, winner: null, seat: self }));
  } });
  await s.page.fill('#name', 'Ana');
  await s.page.click('button[type=submit]');
  await s.page.waitForSelector('#s-play:not([hidden])');
  return s;
}

// 3. Jogar (2.5D, Suleiman com 3 na fila): toque manda no pointerdown; segurar 2 s = 1 mensagem.
{
  const s = await play('play');
  check(await s.page.locator('#status .piece').count() === 4, 'play: fila de 3 + 1 hold');
  check(await s.page.locator('[data-action=forward]').count() === 0, 'play: 2.5D sem frente/tras');
  await s.shot('3-play-portrait.png');
  const before = s.sent.filter((m) => m.t === 'cmd').length;
  const box = await s.page.locator('[data-action=left]').boundingBox();
  await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await s.page.mouse.down();
  await s.page.waitForTimeout(200);
  const onDown = s.sent.filter((m) => m.t === 'cmd').length - before;
  check(onDown === 1, 'play: comando sai no pointerdown');
  await s.page.waitForTimeout(1800);
  await s.page.mouse.up();
  await s.page.waitForTimeout(100);
  const n = s.sent.filter((m) => m.t === 'cmd').length - before;
  check(n <= 2, `play: segurar esquerda 2 s = ${n} mensagem(ns) (<= 2)`);
  await s.page.keyboard.down('Space');
  await s.page.waitForTimeout(50);
  check(s.sent.at(-1)?.cmd?.t === 'hard', 'play: Space manda hard no keydown');
  await s.page.keyboard.up('Space');
  await s.ctx.close();
}

// 3b. Paisagem, 3D, Frederico com 2 holds.
{
  const s = await play('play-landscape', { landscape: true, difficulty: 'STAFF', self: selfSnap({ character: 'frederico', queue: ['S'], holds: ['I', null] }) });
  check(await s.page.locator('[data-action=forward]').count() === 1, 'play 3D: frente/tras aparecem');
  check(await s.page.locator('[data-action=hold1]').count() === 1, 'play: Frederico tem hold 2');
  check(await s.page.locator('[data-action=rotXp]').count() === 1, 'play 3D: giro em x');
  await s.shot('3b-play-landscape-3d.png');
  await s.ctx.close();
}

// 4. Travado: 429 + flags que travam + flags so visuais. Cada uma precisa aparecer.
{
  const effects = [
    { id: 'adr-review', ticksLeft: 200 }, { id: 'cors', ticksLeft: 400 }, { id: 'status-modal', ticksLeft: 300 },
    { id: 'crisis', ticksLeft: 240 }, { id: 'pixel-tremor', ticksLeft: 240 }, { id: 'stress:7', ticksLeft: 60 },
  ];
  const s = await play('locked', { self: selfSnap({ character: 'emilson', lockedTicks: 144, effects }) });
  const locks = await s.page.locator('[data-lock]').allTextContents();
  check(locks.length === 4, `travado: 4 motivos (429 + adr + cors + modal), achou ${locks.length}`);
  check(locks.some((t) => t.includes('HTTP 429')), 'travado: texto HTTP 429');
  for (let i = 0; i < locks.length; i++) check(await visible(s.page, `[data-lock] >> nth=${i}`), `travado: motivo ${i + 1} visivel`);
  for (const id of ['crisis', 'pixel-tremor', 'stress:7']) check(await visible(s.page, `[data-effect="${id}"]`), `efeito ${id} visivel`);
  check(await s.page.evaluate(() => document.body.classList.contains('locked')), 'travado: botoes apagados');
  await s.shot('4-locked.png');
  await s.ctx.close();
}

// 5. Samuel: terminal JSON cinza no proprio controle.
{
  const s = await play('json', { self: selfSnap({ character: 'samuel', effects: [{ id: 'json-terminal', ticksLeft: -1 }] }) });
  const look = await s.page.evaluate(() => ({ on: document.body.classList.contains('json-terminal'), font: getComputedStyle(document.querySelector('.pad button')).fontFamily, text: document.getElementById('status').textContent }));
  check(look.on, 'samuel: classe json-terminal');
  check(/mono|Menlo|Consolas/i.test(look.font), `samuel: fonte monoespacada (${look.font})`);
  check(look.text.includes('"queue"'), 'samuel: status em JSON');
  await s.shot('5-json-terminal.png');
  await s.ctx.close();
}

await browser.close();
if (failures.length) { console.error(`\n${failures.length} falha(s)`); process.exit(1); }
console.log('\ntelas: todas ok');
