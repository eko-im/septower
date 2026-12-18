// Screenshot + fps da arena em Chromium headless (WebGL2). Uso, depois de `npm run build -w @septower/arena`:
//   PLAYWRIGHT=/caminho/node_modules/playwright node apps/arena/scripts/shots.mjs [--out DIR] [--update] [--fps 30]
// Sem PLAYWRIGHT, tenta `import('playwright')`. O repo nao depende de Playwright: o CI instala em /tmp e roda
// isto com --fps 0 (pixel-diff sem medir fps, o runner nao tem GPU).
// Falha (exit 1) por regressao contra os PNG versionados, raio ausente, Copiloto sem pixels nas celulas
// recomendadas ou p95 de fps abaixo de 55.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const dist = join(here, 'dist');
const refDir = join(here, 'test', 'shots');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const out = resolve(opt('--out', join(tmpdir(), 'septower-shots')));
const update = args.includes('--update');
// --update grava a referencia e compara com ela mesma (diff 0): no CI isso seria um teste que nunca falha.
// As referencias sao arquivos commitados; atualizar e passo manual fora do CI.
if (update && process.env.CI) {
  console.error('shots: --update recusado no CI (geraria e compararia no mesmo run); copie os PNG do artefato e commite');
  process.exit(1);
}
const fpsSeconds = Number(opt('--fps', '30'));
/** Fracao maxima de pixels diferentes (canal > 24/255) antes de reprovar. */
// Medido: 2 execucoes seguidas no mesmo host dao 0 px de diferenca; 0,02% (~400 px) cabe ruido de driver
// e ainda pega 1 peca escondida (4 cubos de ~17 px = ~1200 px).
const MAX_DIFF = Number(opt('--max-diff', '0.0002'));
mkdirSync(out, { recursive: true });

const pw = process.env.PLAYWRIGHT ? await import(pathToFileURL(process.env.PLAYWRIGHT.endsWith('.js') || process.env.PLAYWRIGHT.endsWith('.mjs') ? process.env.PLAYWRIGHT : join(process.env.PLAYWRIGHT, 'index.mjs')).href) : await import('playwright');
const { chromium } = pw.default ?? pw;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/ref/')) {
    const f = join(refDir, url.pathname.slice(5));
    if (!existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'image/png' }).end(readFileSync(f));
    return;
  }
  let p = url.pathname.replace(/^\/arena\/?/, '');
  if (!p) p = 'index.html';
  const f = join(dist, p);
  if (!f.startsWith(dist) || !existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/arena/`;

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));

const failures = [];
const report = { scenes: {}, fps: null };

/** Compara o quadro INTEIRO. Sondas opcionais contam tambem os pixels alterados junto a cada celula. */
async function pixelDelta(ref, png, probes = [], cellPx = 0) {
  return page.evaluate(async ({ ref, cur, probes, cellPx }) => {
    const load = (src) => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
    const [a, b] = await Promise.all([load(ref), load(cur)]);
    if (a.width !== b.width || a.height !== b.height) throw new Error('dimensoes diferentes no pixel-diff');
    const c = new OffscreenCanvas(a.width, a.height);
    const x = c.getContext('2d');
    x.drawImage(a, 0, 0);
    const da = x.getImageData(0, 0, a.width, a.height).data;
    x.clearRect(0, 0, a.width, a.height);
    x.drawImage(b, 0, 0, a.width, a.height);
    const db = x.getImageData(0, 0, a.width, a.height).data;
    let bad = 0, outside = 0;
    const perCell = probes.map(() => 0);
    for (let i = 0; i < da.length; i += 4) {
      if (Math.abs(da[i] - db[i]) <= 24 && Math.abs(da[i + 1] - db[i + 1]) <= 24 && Math.abs(da[i + 2] - db[i + 2]) <= 24) continue;
      bad++;
      if (!probes.length) continue;
      const px = (i / 4) % a.width, py = Math.floor(i / 4 / a.width);
      let near = false;
      for (let j = 0; j < probes.length; j++) {
        const dist = Math.max(Math.abs(px - probes[j].x), Math.abs(py - probes[j].y));
        if (dist <= cellPx * 0.35) perCell[j]++;
        if (dist <= cellPx * 1.5) near = true;
      }
      if (!near) outside++;
    }
    return { fraction: bad / (da.length / 4), pixels: da.length / 4, changed: bad, perCell, outside };
  }, { ref, cur: `data:image/png;base64,${png.toString('base64')}`, probes, cellPx });
}

async function scene(name, query) {
  await page.goto(`${base}?engine=webgl&quality=high&freeze=1&${query}`);
  await page.waitForFunction(() => window.__arena && window.__arena.stats().cubes >= 0, null, { timeout: 30000 });
  // Deixa o ambiente, as sombras e o bloom assentarem.
  await page.waitForTimeout(2500);
  const stats = await page.evaluate(() => {
    // Altura real da letra do nome (px CSS) e lado de 1 cubo na tela.
    const names = [...document.querySelectorAll('.hud .seat:not([hidden]) .name')];
    const nameFontPx = names.length ? Math.min(...names.map((n) => parseFloat(getComputedStyle(n).fontSize))) : null;
    return { ...window.__arena.stats(), beam: window.__arena.beam(), cubePx: window.__arena.cubePx(), nameFontPx, names: names.length };
  });
  // Runner do CI (4 vCPU, swiftshader): o 1o quadro passou dos 30 s padrao do Playwright.
  const png = await page.screenshot({ type: 'png', timeout: 120000 });
  writeFileSync(join(out, `${name}.png`), png);
  if (update) { mkdirSync(refDir, { recursive: true }); writeFileSync(join(refDir, `${name}.png`), png); }
  const ref = `${base.replace('/arena/', '')}/ref/${name}.png`;
  const d = update ? 0 : existsSync(join(refDir, `${name}.png`)) ? (await pixelDelta(ref, png)).fraction : null;
  report.scenes[name] = { ...stats, diff: d };
  if (d === null) failures.push(`${name}: sem referencia em test/shots/ (rode com --update)`);
  else if (d > MAX_DIFF) failures.push(`${name}: ${(d * 100).toFixed(2)}% dos pixels diferem da referencia (limite ${MAX_DIFF * 100}%)`);
  return stats;
}

/**
 * Primeira tela (#33, E1 da auditoria r5): o nome do jogo no topo e maior que o codigo da sala, e o palco livre:
 * cada pedestal e cada boneco dentro da tela e fora dos paineis. Sem isso a pessoa que chega nao ve o que e o jogo.
 */
const landing = () => page.evaluate(() => {
  const logo = document.querySelector('.lobby .logo');
  const code = document.querySelector('.lobby .code');
  const fs = (e) => (e ? parseFloat(getComputedStyle(e).fontSize) : 0);
  const covers = [...document.querySelectorAll('.lobby .panel, .lobby .howto, .lobby .brand')].map((e) => e.getBoundingClientRect());
  const r = logo?.getBoundingClientRect();
  const title = !!logo && logo.textContent === 'SEPTOWER' && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight / 3 && fs(logo) > fs(code);
  const pts = [];
  // Boneco: 3,7 m a direita do pedestal (packages/avatars STAND), cabeca ~2,5 m acima do chao (y = -1).
  for (let i = 0; i < 7; i++) for (const [x, y] of [[0, 0], [3.7, 1.5], [3.7, -0.5]]) { const p = window.__arena.project(i, x, y); if (p.visible) pts.push({ i, x, y, sx: p.x, sy: p.y }); }
  const bad = pts.filter((p) => p.sx < 8 || p.sx > innerWidth - 8 || p.sy < 0 || p.sy > innerHeight - 4 || covers.some((c) => p.sx >= c.left && p.sx <= c.right && p.sy >= c.top && p.sy <= c.bottom));
  return { title, logoPx: fs(logo), codePx: fs(code), points: pts.length, bad, cubes: window.__arena.stats().cubes };
});
/** Rotulo META fora de todo HUD de vaga. */
const goalFree = () => page.evaluate(() => {
  const g = document.querySelector('.hud .goal-label');
  if (!g || g.hidden) return { shown: false, hits: [] };
  const a = g.getBoundingClientRect();
  const hits = [...document.querySelectorAll('.hud .seat:not([hidden])')].map((e, i) => ({ i, r: e.getBoundingClientRect() })).filter(({ r }) => r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top).map(({ i }) => i);
  return { shown: true, hits };
});
const checkLanding = (tag, l) => {
  if (!l.title) failures.push(`${tag}: titulo SEPTOWER ausente, fora do topo ou menor que o codigo da sala (${l.logoPx} px vs ${l.codePx} px)`);
  if (l.points < 21) failures.push(`${tag}: palco com ${l.points} de 21 pontos projetados`);
  if (l.bad.length) failures.push(`${tag}: palco cortado ou coberto em ${JSON.stringify(l.bad.slice(0, 4))}`);
  if (l.cubes < 30) failures.push(`${tag}: torre demo com ${l.cubes} cubos (< 30)`);
};

await scene('lobby', 'demo=lobby&cast=c');
report.landing = { '1080p': await landing() };
checkLanding('lobby', report.landing['1080p']);
const match = await scene('match-7', 'demo=match');
report.goalLabel = await goalFree();
if (!report.goalLabel.shown || report.goalLabel.hits.length) failures.push(`match-7: rotulo META ausente ou em cima do HUD das vagas ${report.goalLabel.hits}`);
if (match.cubes < 300) failures.push(`match-7: so ${match.cubes} cubos desenhados`);
if (match.names !== 7) failures.push(`match-7: ${match.names} nomes no HUD, esperado 7`);
// Sofa a 3 m (issue #33): cubo >= 24 px em 1080p. 720p (>= 16 px) e conferido abaixo.
if (match.cubePx < 24) failures.push(`match-7: cubo com ${match.cubePx.toFixed(1)} px na tela (< 24)`);
if (match.nameFontPx < 28) failures.push(`match-7: nome com ${match.nameFontPx} px (< 28)`);
const magic = await scene('magic-hit', 'demo=magic');
// Fixture: 2 cast (ivo -> bento, ciro light) + 2 de demo.ts cueEvents (brisa, bento light) = 4; o pool tem 3 raios.
if (magic.beam < 3) failures.push(`magic-hit: ${magic.beam} raio(s) visivel(is), esperado 3`);
await scene('results', 'demo=results&cast=d');
// Escalacoes extras (demo.ts DEMO_CASTS): a fixture (match-7, magic-hit) senta 7 dos 24; o lobby (c), os resultados (d)
// e esta (b) sentam os outros 17, para todo boneco passar pelo pixel-diff.
await scene('match-7-datacenter', 'demo=match&theme=datacenter&cast=b');

// TV HD 1280x720, sem golden novo: so medidas. Cubo >= 16 px, 7 nomes >= 28 px e o Iniciar do lobby alcancavel (#19).
await page.setViewportSize({ width: 1280, height: 720 });
// quality=low: cubo e botao nao dependem do pos-processo, e o swiftshader do runner carrega bem mais rapido.
await page.goto(`${base}?engine=webgl&quality=low&freeze=1&demo=match`, { timeout: 120000 });
await page.waitForFunction(() => window.__arena && window.__arena.stats().cubes >= 0, null, { timeout: 120000 });
await page.waitForTimeout(2500);
const hd = await page.evaluate(() => {
  const names = [...document.querySelectorAll('.hud .seat:not([hidden]) .name')];
  return { cubePx: window.__arena.cubePx(), names: names.length, nameFontPx: names.length ? Math.min(...names.map((n) => parseFloat(getComputedStyle(n).fontSize))) : null };
});
await page.goto(`${base}?engine=webgl&quality=low&freeze=1&demo=lobby`, { timeout: 120000 });
await page.waitForFunction(() => window.__arena, null, { timeout: 120000 });
await page.waitForTimeout(1000);
report.landing['720p'] = await landing();
checkLanding('lobby 720p', report.landing['720p']);
hd.start = await page.evaluate(() => {
  const b = document.querySelector('.lobby button.big');
  if (!b || b.hidden) return null;
  // #19: o lobby rola (overflow-y: auto); o Iniciar tem de ficar inteiro na tela depois de rolar ate ele, sem nada por cima.
  b.scrollIntoView({ block: 'nearest' });
  const r = b.getBoundingClientRect();
  const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, inView: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && !!hit && b.contains(hit) };
});
report.scenes['match-7-720p'] = hd;
if (hd.cubePx < 16) failures.push(`match-7 720p: cubo com ${hd.cubePx.toFixed(1)} px na tela (< 16)`);
if (hd.names !== 7) failures.push(`match-7 720p: ${hd.names} nomes no HUD, esperado 7`);
if (hd.nameFontPx < 28) failures.push(`match-7 720p: nome com ${hd.nameFontPx} px (< 28)`);
if (!hd.start?.inView) failures.push(`lobby 720p: Iniciar fora da tela (${JSON.stringify(hd.start)})`);
// Favicon (#68): o link do index.html tem de responder 200; sem ele o navegador pede /favicon.ico (404).
report.favicon = await page.evaluate(async () => { const l = document.querySelector('link[rel="icon"]'); return l ? (await fetch(l.href)).status : null; });
if (report.favicon !== 200) failures.push(`favicon: link ausente ou ${report.favicon}`);

// Celular em pe 390x844 (N5, #68): o Iniciar inteiro na tela SEM rolar, sem rolagem lateral, titulo maior que o codigo.
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(500);
const phone = await page.evaluate(() => {
  const lobby = document.querySelector('.lobby');
  lobby.scrollTop = 0;
  lobby.scrollLeft = 0;
  const b = document.querySelector('.lobby button.big');
  const r = b.getBoundingClientRect();
  const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  const fs = (s) => parseFloat(getComputedStyle(document.querySelector(s)).fontSize);
  return {
    w: innerWidth, scrollW: lobby.scrollWidth, logoPx: fs('.lobby .logo'), codePx: fs('.lobby .code'),
    start: { top: r.top, bottom: r.bottom, left: r.left, right: r.right, inView: !b.hidden && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && !!hit && b.contains(hit) },
  };
});
report.scenes['lobby-390x844'] = phone;
if (!phone.start?.inView) failures.push(`lobby 390x844: Iniciar fora da tela sem rolar (${JSON.stringify(phone.start)})`);
if (phone.scrollW > phone.w) failures.push(`lobby 390x844: rolagem lateral (${phone.scrollW} px > ${phone.w} px)`);
if (!(phone.logoPx > phone.codePx)) failures.push(`lobby 390x844: titulo ${phone.logoPx} px nao e maior que o codigo ${phone.codePx} px`);

// Prova diferencial sem golden novo: cena e camera identicas, so a presenca de placementHint varia.
// Checa o quadro inteiro e as quatro celulas do T girado (coordenadas da fixture, nao do renderer).
await page.setViewportSize({ width: 800, height: 500 });
report.copiloto = {};
for (const theme of ['arcane', 'datacenter']) {
  const watch = theme === 'datacenter' ? '&room=KXTR' : ''; // Segundo par: mesma dica publica na TV espectadora.
  let baseline;
  for (const on of [false, true]) {
    await page.goto(`${base}?engine=webgl&quality=high&freeze=1&demo=copiloto&theme=${theme}&hint=${Number(on)}${watch}`);
    await page.waitForFunction(() => window.__arena?.stats().cubes === 8, null, { timeout: 120000 });
    await page.evaluate(() => window.__arena.ready());
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const { viewer, hintCells, cellPx, probes } = await page.evaluate(() => ({
      viewer: document.querySelector('.lobby button.big').hidden ? 'spectator' : 'host',
      hintCells: window.__arena.stats().hintCells, cellPx: window.__arena.cubePx(),
      probes: [[-1.5, 0.5], [-1.5, 1.5], [-1.5, 2.5], [-0.5, 1.5]].map(([x, y]) => window.__arena.project(0, x, y)),
    }));
    const name = `copiloto-${theme}-${on ? 'com' : 'sem'}`;
    const png = await page.screenshot({ path: join(out, `${name}.png`), timeout: 120000 });
    if (viewer !== (watch ? 'spectator' : 'host')) failures.push(`${name}: papel inesperado da TV: ${viewer}`);
    if (hintCells !== (on ? 4 : 0)) failures.push(`${name}: ${hintCells} celulas no desenho`);
    if (!on) { baseline = { png, hintCells }; continue; }
    const d = await pixelDelta(`data:image/png;base64,${baseline.png.toString('base64')}`, png, probes, cellPx);
    report.copiloto[theme] = { viewer, withoutHint: baseline.hintCells, hintCells, cellPx, probes, ...d };
    if (!Number.isFinite(cellPx) || cellPx <= 0 || probes.some((p) => !p.visible) || d.perCell.some((px) => px < Math.max(12, cellPx * cellPx * 0.04))) failures.push(`${name}: falta contraste nas posicoes previstas (${d.perCell})`);
    if (d.outside > d.pixels * MAX_DIFF) failures.push(`${name}: ${d.outside} pixels tambem mudaram fora da dica`);
  }
}

const fpsQuality = opt('--quality', 'high');
if (fpsSeconds > 0) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${base}?engine=webgl&debug=1&demo=match&quality=${fpsQuality}`);
  await page.waitForFunction(() => window.__arena, null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  await page.evaluate(() => window.__arena.meter.reset());
  await page.waitForTimeout(fpsSeconds * 1000);
  const r = await page.evaluate(() => {
    const s = window.__arena.meter.samples();
    const sorted = [...s].sort((a, b) => a - b);
    const p = (q) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
    const st = window.__arena.stats();
    return { frames: s.length, meanMs: s.reduce((a, b) => a + b, 0) / s.length, p50Ms: p(0.5), p95Ms: p(0.95), drawCalls: st.drawCalls, cubes: st.cubes, engine: st.engine };
  });
  // fps p95 = 1000 / (tempo de quadro p95): 95% dos quadros sao pelo menos tao rapidos.
  r.fpsP95 = 1000 / r.p95Ms;
  r.renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'desconhecido';
  });
  report.fps = r;
  if (r.fpsP95 < 55) failures.push(`fps: p95 ${r.fpsP95.toFixed(1)} < 55 (${r.renderer})`);
}

await browser.close();
server.close();
writeFileSync(join(out, 'report.json'), JSON.stringify({ report, failures, logs: logs.slice(-40) }, null, 2));
console.log(JSON.stringify(report, null, 2));
if (failures.length) {
  console.error(`shots: ${failures.length} falha(s)\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('shots: ok');
