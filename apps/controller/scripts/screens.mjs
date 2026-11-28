// Teste de tela do controle: Chromium headless em viewport de celular, servidor falso via routeWebSocket.
// Falha (exit 1) se uma tela, trava ou efeito nao aparecer; grava um PNG por cena.
// Uso (depois de `npm run build -w @septower/controller`):
//   PLAYWRIGHT=/caminho/node_modules/playwright/index.js OUT=/tmp/shots node apps/controller/scripts/screens.mjs
// O Playwright nao e dependencia do repo: o CI (.github/workflows/ci.yml) instala em /tmp e aponta PLAYWRIGHT para la.
import { EventEmitter, once } from 'node:events';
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
  finished: false, eliminated: false, lockedTicks: 0, effects: [],
  magic: { charge: 0, progress: 3, cooldownTicks: 0, shield: false }, targets: [1, 2], ...extra,
});
// Ids do elenco lidos do SSOT (roster.ts): a contagem de cartas segue o elenco, sem numero fixo.
const ROSTER_IDS = [...readFileSync(fileURLToPath(new URL('../../../packages/shared/src/roster.ts', import.meta.url)), 'utf8').matchAll(/^ {4}id: '(\w+)'/gm)].map((m) => m[1]);
const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/shared/fixtures/snapshot-7.json', import.meta.url)), 'utf8'));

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
  return { ctx, page, sent, push, shot, disconnect: (code) => server.close({ code }) };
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

// 2. Escolher: todos os personagens do elenco, Lauma tomada; reload retoma a mesma vaga pela seatToken.
{
  const reply = (m, ws) => {
    if (m.t === 'join' || m.t === 'resume') {
      const code = m.t === 'join' ? m.room : m.seatToken === TOKEN ? 'KXQT' : 'ABCD';
      ws.send(JSON.stringify({ t: 'seat', index: 0, seatToken: code === 'KXQT' ? TOKEN : 'B'.repeat(24) }));
      ws.send(JSON.stringify({ t: 'room', state: room({ code }) }));
    }
  };
  const s = await open('pick', { onClient: reply });
  await s.page.fill('#name', 'Ana');
  await s.page.click('button[type=submit]');
  await s.page.waitForSelector('#s-pick:not([hidden])');
  check(await s.page.locator('.card').count() === ROSTER_IDS.length, `pick: ${ROSTER_IDS.length} cartas`);
  for (const [who, ability] of [['Rafael', 'Laço Certeiro'], ['Rose', 'Planta Aprovada']]) {
    check(await s.page.locator('.card', { hasText: who }).filter({ hasText: ability }).count() === 1, `pick: carta de ${who} com ${ability}`);
  }
  const stories = await s.page.locator('.card .flavor:visible').allTextContents();
  check(stories.every((line) => line.trim()) && new Set(stories).size === ROSTER_IDS.length, 'pick: cada personagem apresenta sua própria micro-história');
  check(await s.page.locator('.card', { hasText: 'Lauma' }).isDisabled(), 'pick: Lauma tomada e desligada');
  check(await s.page.locator('#ready').isDisabled(), 'pick: pronto desligado sem personagem');
  await s.shot('2-pick.png');
  await s.page.reload();
  await s.page.waitForSelector('#s-pick:not([hidden])');
  const resume = s.sent.find((m) => m.t === 'resume');
  check(resume?.seatToken === TOKEN, 'reload: manda resume com a mesma seatToken');
  check(!s.sent.slice(s.sent.indexOf(resume)).some((m) => m.t === 'join'), 'reload: nao pede vaga nova');
  await s.page.goto(`${ORIGIN}/play/?room=ABCD`);
  await s.page.waitForFunction(() => document.getElementById('net')?.textContent === 'conectado');
  await s.page.click('button[type=submit]');
  await s.page.waitForSelector('#s-pick:not([hidden])');
  check((await s.page.textContent('#pick-room')).includes('ABCD'), 'outro QR: entra na sala pedida em vez de retomar a anterior');
  await s.page.goto(`${ORIGIN}/play/?room=KXQT`);
  await s.page.waitForSelector('#s-pick:not([hidden])');
  check((await s.page.textContent('#pick-room')).includes('KXQT'), 'voltar ao primeiro QR retoma sua propria vaga');
  s.push({ t: 'room', state: room({ phase: 'results' }) });
  s.push({ t: 'results', winner: 0, rows: [{ matchIndex: 0, name: 'Ana', character: 'suleiman', bot: false, height: 4.5, lostBlocks: 1, finished: true, eliminated: false, magicCast: 0, magicTaken: 0 }] });
  await s.page.waitForSelector('#rows li.win');
  check((await s.page.textContent('#rows li.win')).includes('Ana - 4.5 m'), 'placar recebido apos resume mostra vencedor e altura');
  await s.ctx.close();
}

/** Abre direto na tela de jogo. */
const RIVALS = [seat(1, { name: 'Bia', character: 'lauma', matchIndex: 1 }), seat(2, { name: 'Caio', character: 'rogerio', matchIndex: 2 })];
async function play(name, { difficulty = 'PLENO', self = selfSnap(), landscape = false, onCmd = () => {} } = {}) {
  const s = await open(name, { landscape, onClient: (m, ws) => {
    if (m.t === 'cmd') onCmd(m.cmd, ws);
    if (m.t !== 'join' && m.t !== 'resume') return;
    ws.send(JSON.stringify({ t: 'seat', index: 0, seatToken: TOKEN }));
    ws.send(JSON.stringify({ t: 'room', state: room({ phase: 'playing', config: { ...room().config, difficulty }, seats: [seat(0, { name: 'Ana', character: self.character, matchIndex: 0 }), ...RIVALS] }) }));
    ws.send(JSON.stringify({ t: 'self', tick: 1200, winner: null, seat: self }));
  } });
  await s.page.fill('#name', 'Ana');
  await s.page.click('button[type=submit]');
  await s.page.waitForSelector('#s-play:not([hidden])');
  return s;
}

// 3. Jogar (2.5D, Suleiman com 3 na fila): toque manda no pointerdown; segurar 2 s repete entre 2 e 40; soltar para.
{
  const soft = new EventEmitter();
  const s = await play('play', { onCmd: (cmd) => { if (cmd.t === 'soft') soft.emit(cmd.on ? 'on' : 'off'); } });
  check(await s.page.locator('#status .piece').count() === 4, 'play: fila de 3 + 1 hold');
  check(await s.page.locator('[data-action=forward]').count() === 0, 'play: 2.5D sem frente/tras');
  // Regras fixas do Suleiman (traitChips): sem este laco em main.ts o controle nao mostra nenhuma.
  for (const id of ['lowMassMul', 'fallSpeedMul']) check(await visible(s.page, `[data-trait="${id}"]`), `play: regra fixa ${id} visivel`);
  await s.shot('3-play-portrait.png');
  const before = s.sent.filter((m) => m.t === 'cmd').length;
  const box = await s.page.locator('[data-action=left]').boundingBox();
  await s.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await s.page.mouse.down();
  await s.page.waitForTimeout(40);
  const onDown = s.sent.filter((m) => m.t === 'cmd').length - before;
  check(onDown === 1, 'play: comando sai no pointerdown');
  await s.page.waitForTimeout(1960);
  await s.page.mouse.up();
  const n = s.sent.filter((m) => m.t === 'cmd').length - before;
  check(n >= 2 && n <= 40, `play: segurar esquerda 2 s = ${n} mensagens (2..40)`);
  check(s.sent.slice(-n).every((m) => m.cmd?.t === 'move' && m.cmd.dx === -1), 'play: so move para a esquerda');
  await s.page.waitForTimeout(300);
  check(s.sent.filter((m) => m.t === 'cmd').length - before === n, 'play: soltar para a repeticao na hora');
  await s.page.keyboard.down('Space');
  await s.page.waitForTimeout(50);
  check(s.sent.at(-1)?.cmd?.t === 'hard', 'play: Space manda hard no keydown');
  await s.page.keyboard.up('Space');
  const pressed = once(soft, 'on', { signal: AbortSignal.timeout(5000) });
  await s.page.keyboard.down('ArrowDown');
  await pressed;
  const reset = once(soft, 'off', { signal: AbortSignal.timeout(5000) });
  await s.disconnect(1001);
  await reset;
  await s.page.waitForSelector('#s-play:not([hidden])');
  await s.page.keyboard.up('ArrowDown');
  check(s.sent.slice(-3).map((m) => m.t === 'cmd' ? `${m.cmd.t}:${m.cmd.on}` : m.t).join() === 'soft:true,resume,soft:false', 'resume em jogo solta soft do socket anterior');
  await s.disconnect(4001);
  await s.page.waitForFunction(() => document.getElementById('net')?.textContent === 'desconectado');
  await s.page.waitForTimeout(750); // cobre o primeiro retry de 500 ms
  check(s.sent.filter((m) => m.t === 'resume').length === 1 && await s.page.locator('#join').isHidden(), 'vaga em outra aba: nao reconecta nem oferece entrar pelo socket fechado');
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

// 3c. Magia: carga cheia, light manda direto, dark abre o seletor so com self.targets; bad_target vira texto.
{
  const magic = new EventEmitter();
  const charged = selfSnap({ character: 'nelcael', magic: { charge: 1, progress: 0, cooldownTicks: 0, shield: true }, targets: [2, 1] });
  const s = await play('magic', {
    self: charged,
    onCmd: (cmd, ws) => {
      if (cmd.t !== 'magic' || cmd.side !== 'dark') return;
      magic.emit('dark', cmd);
      if (cmd.target === 1) ws.send(JSON.stringify({ t: 'error', code: 'bad_target' }));
    },
  });
  check((await s.page.textContent('[data-magic]')).includes('magia pronta'), 'magia: carga cheia no status');
  check(await visible(s.page, '[data-shield]'), 'magia: escudo visivel');
  await s.page.locator('#magic-light').dispatchEvent('pointerdown');
  check(JSON.stringify(s.sent.at(-1)?.cmd) === JSON.stringify({ t: 'magic', side: 'light' }), 'magia: light enviada no pointerdown');
  await s.page.keyboard.press('n');
  await s.page.waitForSelector('#picker:not([hidden])');
  const opts = await s.page.locator('#picker-list button').allTextContents();
  check(opts.length === 2 && opts[0].includes('Caio') && opts[1].includes('Bia'), `magia: seletor com os 2 alvos de self.targets (${opts.join(' | ')})`);
  await s.shot('3c-magic-picker.png');
  await s.page.keyboard.press('Tab'); // Do primeiro alvo (Caio) ao segundo (Bia).
  const bia = s.page.locator('#picker-list [data-target="1"]');
  const selected = await bia.elementHandle(); // Guarda o no, nao um locator que encontraria outro botao.
  check(await bia.evaluate((el) => el === document.activeElement), 'magia: Tab seleciona Bia');
  const seats = [seat(0, { name: 'Ana', character: charged.character, matchIndex: 0 }), ...RIVALS];
  s.push({ t: 'room', state: room({ phase: 'playing', seats }) });
  s.push({ t: 'self', tick: 1201, winner: null, seat: { ...charged, height: 6.5 } });
  await s.page.waitForFunction(() => document.getElementById('status').textContent.includes('6.5 m'));
  check(await selected.evaluate((el) => el.isConnected && el === document.activeElement), 'magia: snapshots de room/self preservam o botao focado de Bia');
  await s.page.keyboard.press('Enter');
  await s.page.waitForFunction(() => document.getElementById('play-msg')?.textContent !== '');
  check(JSON.stringify(s.sent.at(-1)?.cmd) === JSON.stringify({ t: 'magic', side: 'dark', target: 1 }), 'magia: Enter envia o alvo que manteve o foco');
  check((await s.page.textContent('#play-msg')).includes('alvo inválido'), 'magia: bad_target vira "alvo inválido"');
  check(await visible(s.page, '#play-msg'), 'magia: aviso de bad_target visivel');
  await s.shot('3d-magic-bad-target.png');
  await s.page.locator('#magic-dark').tap();
  const cast = once(magic, 'dark', { signal: AbortSignal.timeout(5000) });
  await s.page.locator('#picker-list [data-target="2"]').tap();
  check((await cast)[0].target === 2, 'magia: toque em Caio envia target 2');
  await s.page.keyboard.press('n');
  s.push({ t: 'self', tick: 1202, winner: null, seat: { ...charged, targets: [1] } });
  await s.page.waitForFunction(() => document.querySelectorAll('#picker-list button').length === 1);
  check(await bia.textContent() === '1. Bia (lauma)', 'magia: remove Caio e renumera Bia');
  s.push({ t: 'room', state: room({ phase: 'playing', seats: seats.map((r) => r.matchIndex === 1 ? { ...r, name: 'Bea', character: 'pablo' } : r) }) });
  await s.page.waitForFunction(() => document.querySelector('#picker-list button').textContent === '1. Bea (pablo)');
  s.push({ t: 'self', tick: 1203, winner: null, seat: { ...charged, targets: [] } });
  await s.page.locator('#picker').waitFor({ state: 'hidden' });
  await s.ctx.close();
}

// 3e. Sem carga: botoes desligados, progresso; recarga mostra segundos.
{
  const s = await play('magic-off', { self: selfSnap({ character: 'pablo', magic: { charge: 0, progress: 0, cooldownTicks: 1800, shield: false } }) });
  check(await s.page.locator('#magic-light').isDisabled() && await s.page.locator('#magic-dark').isDisabled(), 'magia: sem carga, botoes desligados');
  check((await s.page.textContent('[data-magic]')).includes('recarga 15 s'), 'magia: recarga 15 s');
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
  check((await s.page.locator('[data-lock]').evaluateAll((els) => els.map((e) => e.dataset.lock))).join() === 'locked,adr-review,cors,status-modal', 'travado: ids dos motivos');
  for (let i = 0; i < locks.length; i++) check(await visible(s.page, `[data-lock] >> nth=${i}`), `travado: motivo ${i + 1} visivel`);
  for (const id of ['crisis', 'pixel-tremor', 'stress:7']) check(await visible(s.page, `[data-effect="${id}"]`), `efeito ${id} visivel`);
  check(await s.page.evaluate(() => document.body.classList.contains('locked')), 'travado: botoes apagados');
  await s.shot('4-locked.png');
  await s.ctx.close();
}

// 4b. Fixture de 7 vagas (todos os EFFECT_IDS): cada efeito de cada vaga aparece, como motivo de trava ou etiqueta.
for (const seatSnap of fixture.seats) {
  const { bodies: _b, ...own } = seatSnap;
  const s = await play(`fixture-${own.index}`, { self: { ...own, index: 0, targets: [1, 2] } });
  for (const e of own.effects) {
    const sel = `[data-effect="${e.id}"], [data-lock="${e.id}"]`;
    const json = e.id === 'json-terminal' || own.effects.some((x) => x.id === 'json-terminal');
    const ok = json ? (await s.page.textContent('#status')).includes(e.id) : await visible(s.page, sel);
    check(ok, `fixture vaga ${own.index} (${own.character}): ${e.id} visivel`);
  }
  if (own.effects.some((x) => x.id === 'fake-preview')) {
    check((await s.page.locator('#status .piece').first().textContent()) === '?', `fixture vaga ${own.index}: fila falsa vira ?`);
  }
  await s.shot(`6-fixture-seat${own.index}-${own.character}.png`);
  await s.ctx.close();
}

// 5. Samuel: terminal JSON cinza no proprio controle.
{
  const s = await play('json', { self: selfSnap({ character: 'samuel', effects: [{ id: 'json-terminal', ticksLeft: -1 }] }) });
  check(await s.page.evaluate(() => document.body.classList.contains('json-terminal')), 'samuel: tela inteira cinza');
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
