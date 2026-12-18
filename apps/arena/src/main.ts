// Arena (TV): conecta em /ws, cria ou assiste a sala e desenha os snapshots. Nunca roda fisica.
// ?engine=webgl forca WebGL2 · ?debug=1 mostra fps · ?demo=lobby|match|magic|results|copiloto cena fixa sem servidor (?cast=b|c|d troca vagas da fixture).
import { isRoomCode, parseServerMsg, type ArenaMsg, type ClientMsg, type ResultRow, type RoomState } from '@septower/shared/net';
import type { MatchSnapshot } from '@septower/shared/view';
import { Sfx } from './audio.js';
import { DEMO_CASTS, FIXTURE, copilotoSample, demoResults, demoRoom, lobbyDemo, recast, shapesOf, towerize } from './demo.js';
import { Arena, createEngine, type SeatScreen } from './scene.js';
import { DIFFICULTIES, MODES, PHYSICS, matchRules } from './shared.js';
import { Hud, Lobby, Results } from './ui.js';
import { FrameMeter } from './meter.js';

const q = new URLSearchParams(location.search);
const demo = q.get('demo');
const debug = q.get('debug') === '1';
const canvas = document.getElementById('view') as HTMLCanvasElement;
const { engine, kind } = await createEngine(canvas, q.get('engine'));
const arena = new Arena(engine, kind);
// ?quality=high|low fixa; sem o parametro, comeca em high e desce para low se o p95 passar de 20 ms.
const forcedQuality = q.get('quality');
if (forcedQuality === 'low' || forcedQuality === 'high') arena.setQuality(forcedQuality);
const sfx = new Sfx();

let ws: WebSocket | null = null;
let room: RoomState | null = null;
let host = false;
let results: { winner: number | null; rows: ResultRow[] } | null = null;
const send = (m: ClientMsg) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };

const handlers = {
  send: (m: ArenaMsg) => send(m),
  onStart: () => { void sfx.unlock(); send({ t: 'start' }); },
  onAgain: () => { void sfx.unlock(); send({ t: 'again' }); },
};
const lobby = new Lobby(handlers);
const hud = new Hud();
const resultsUi = new Results(handlers);
const status = document.getElementById('status')!;
// Auditoria 2 Q1: so a anfitria encerra; antes a unica saida era fechar a TV e reescanear o QR.
const endBtn = document.createElement('button');
endBtn.className = 'end-match';
endBtn.textContent = 'Encerrar';
endBtn.addEventListener('click', () => send({ t: 'end' }));
hud.root.append(endBtn);
document.getElementById('ui')!.append(hud.root, lobby.root, resultsUi.root);
// Sair: so aparece com conta Google conectada (GET /auth/logout pede confirmacao). Fora das cenas ?demo= (capturas do CI).
// Abre em outra aba: sair desta pagina fecharia o socket e a sala perderia a anfitria antes de confirmar.
if (!demo) {
  // Antes da primeira mensagem do servidor so o lobby aparece (o link nao fica sob HUD ou resultados).
  hud.root.hidden = resultsUi.root.hidden = true;
  void fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' }).then((r) => {
    if (r.status !== 200) return;
    const out = document.createElement('a');
    out.className = 'logout';
    out.href = '/auth/logout';
    out.target = '_blank';
    out.rel = 'noopener';
    out.textContent = 'Sair';
    lobby.root.append(out);
  }, () => {});
}
// Espectadora tambem destrava o som no primeiro toque.
addEventListener('pointerdown', () => { void sfx.unlock(); }, { once: true });

arena.outside = {
  sound: (id) => sfx.play(id),
  flash: (seat, kind, by) => hud.flash(seat, kind, by),
};

// Palco do lobby: bonecos na faixa de baixo, nenhum cortado (o da ultima vaga fica 3,7 m a direita do pedestal),
// e a torre demo subindo atras. Sem movimento com prefers-reduced-motion e na cena congelada.
const STAGE = { right: 5, lift: 0.36 } as const;
const stageDemo = lobbyDemo(FIXTURE);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let stageStill = reduceMotion;
let stageShapes = false;
let stageTick = 0;
let stageTimer: ReturnType<typeof setInterval> | null = null;

function stagePush(): void {
  if (room?.phase !== 'lobby') return;
  const chars = arena.places.map((_, i) => room!.seats[i]?.character ?? null);
  stageTick += 4;
  arena.push(stageDemo.snapshot(stageTick, chars, stageStill), performance.now());
}

function stage(on: boolean): void {
  arena.stage = on ? STAGE : null;
  if (!on) {
    if (stageTimer !== null) clearInterval(stageTimer);
    stageTimer = null;
    return;
  }
  if (!stageShapes) { arena.addShapes(stageDemo.shapes); stageShapes = true; }
  // Dois snapshots: a interpolacao precisa de prev e next.
  stagePush();
  stagePush();
  if (!stageStill && stageTimer === null) stageTimer = setInterval(stagePush, (4 / PHYSICS.tickHz) * 1000);
}

function applyRoom(next: RoomState): void {
  // Outra sala pode estar na mesma fase e recomecar os ticks: nao reaproveite o snapshot anterior.
  if (room?.code !== next.code || (room?.phase !== next.phase && next.phase !== 'results')) {
    arena.reset();
    stageShapes = false;
    hud.reset();
    results = null;
  }
  const sr = next.series;
  seriesEndsAt = next.phase === 'results' && sr?.nextInSeconds != null
    ? (room?.phase === 'results' && seriesEndsAt !== null ? seriesEndsAt : performance.now() + sr.nextInSeconds * 1000)
    : null;
  room = next;
  const c = next.config;
  // Textos de evento seguem as regras da sala (ex.: na SURVIVAL Sexta 6 vagas o cabo do Jonas não puxa).
  arena.cues.setRules(c.mode, c.difficulty);
  if (arena.theme !== c.theme) arena.setTheme(c.theme);
  const goal = matchRules(c.mode, c.difficulty).goalHeight;
  arena.setGoal(Number.isFinite(goal) ? goal : null);
  arena.setSeats(Math.max(1, arena.places.length), DIFFICULTIES[c.difficulty].lockZ);
  // No lobby o boneco aparece no pedestal assim que o jogador escolhe (na partida vem do snapshot).
  if (next.phase === 'lobby') {
    // Partida anterior menor que o lobby: abre pedestal para quem entrou depois.
    if (next.seats.length > arena.places.length) arena.setSeats(next.seats.length, DIFFICULTIES[c.difficulty].lockZ);
    arena.avatars.setCharacters(next.seats.map((s) => s.character));
  }
  showPhase();
}

function showPhase(): void {
  const phase = room?.phase ?? 'lobby';
  arena.setPlacementVisible(phase === 'playing' && results === null);
  lobby.root.hidden = phase !== 'lobby';
  hud.root.hidden = phase !== 'playing';
  // shortcut: as cenas ?demo= (capturas de referencia do CI) nao tem servidor nem o botao; mostrar la pede --update das referencias.
  endBtn.hidden = !host || demo !== null;
  stage(phase === 'lobby');
  resultsUi.root.hidden = phase !== 'results' || !results;
  if (room) lobby.render(room, host);
  if (results) resultsUi.render(results.winner, results.rows, host, room?.series ?? null, seriesLeft());
  // Intervalo da serie: a contagem anda na TV sem o servidor mandar estado a cada segundo.
  const counting = phase === 'results' && !!room?.series && !room.series.done;
  if (counting && seriesTimer === null) seriesTimer = setInterval(showPhase, 250);
  if (!counting && seriesTimer !== null) { clearInterval(seriesTimer); seriesTimer = null; }
}

let seriesTimer: ReturnType<typeof setInterval> | null = null;
/** Fim do intervalo (relogio da TV), marcado no estado que abriu o intervalo. */
let seriesEndsAt: number | null = null;
function seriesLeft(): number | null {
  return seriesEndsAt === null ? null : Math.ceil((seriesEndsAt - performance.now()) / 1000);
}

function connect(): void {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  const watch = q.get('room');
  ws.addEventListener('open', () => { status.textContent = ''; send(isRoomCode(watch) ? { t: 'watch', room: watch } : { t: 'create' }); });
  ws.addEventListener('close', (e) => {
    arena.setPlacementVisible(false);
    // 4003: acesso revogado (sessao Google venceu ou o email saiu da lista); recarregar leva ao login.
    // 1012: servidor reiniciando (deploy, #77); a sala nova nasce ao recarregar.
    status.textContent = e.code === 4003 ? 'acesso encerrado: recarregue a página para entrar de novo'
      : e.code === 1012 ? 'servidor atualizando: recarregue a página em alguns segundos' : 'desconectado do servidor';
  });
  ws.addEventListener('message', (e) => {
    const m = parseServerMsg(String(e.data));
    if (!m) return;
    switch (m.t) {
      case 'room': applyRoom(m.state); break;
      case 'role': host = m.role === 'host'; showPhase(); break;
      case 'shapes': arena.addShapes(m.shapes); break;
      case 'snapshot': arena.push(m.snap, performance.now()); break;
      case 'results': results = { winner: m.winner, rows: m.rows }; showPhase(); break;
      // server_full tambem sai durante o dreno do deploy (#77): o texto cobre os dois casos.
      case 'error': lobby.error(m.code === 'server_full' ? 'servidor cheio ou atualizando: tente de novo em instantes' : `servidor: ${m.code}`); break;
      case 'seat': case 'self': break;
      default: { const never: never = m; return never; }
    }
  });
}

function runDemo(which: string): void {
  // ?cast=b|c|d: outra escalacao (demo.ts DEMO_CASTS), para o screenshot desenhar os 24.
  const cast = DEMO_CASTS[q.get('cast') ?? ''];
  const fx = cast ? recast(FIXTURE, cast) : FIXTURE;
  const freeze = q.get('freeze') === '1';
  if (freeze) stageStill = true;
  if (freeze) { arena.beamMs = 1e9; arena.still = true; hud.holdMs = 1e9; arena.cues.holdMs = 1e9; }
  host = !isRoomCode(q.get('room')); // Na demo sem socket, ?room= reproduz a TV que assiste.
  if (which === 'lobby') { applyRoom(demoRoom('lobby', fx)); return; }
  const sample = which === 'copiloto' ? copilotoSample(q.get('hint') !== '0') : fx;
  applyRoom(demoRoom('playing', sample));
  if (q.get('theme') === 'datacenter') arena.setTheme('datacenter');
  if (which === 'copiloto') {
    arena.addShapes(shapesOf(sample));
    arena.push(sample, performance.now());
    return;
  }
  const dm = towerize(fx, Number(q.get('height') ?? 12));
  arena.addShapes(dm.shapes);
  const start = performance.now();
  // Dois snapshots para a interpolacao ter prev e next. Os eventos da fixture (cast, hit...) so em ?demo=magic.
  arena.push(dm.snapshot(FIXTURE.tick - 4, false), start - 34);
  arena.push(dm.snapshot(FIXTURE.tick, which === 'magic'), start);
  if (which === 'results') {
    const r = demoResults(dm.snapshot(FIXTURE.tick, false), room!);
    results = { winner: r.winner, rows: r.rows };
    room = { ...room!, phase: 'results' };
    showPhase();
    return;
  }
  if (freeze) return;
  let tick = FIXTURE.tick;
  setInterval(() => {
    tick += 4;
    // Em ?demo=magic os eventos da fixture repetem a cada 3 s.
    arena.push(dm.snapshot(tick, which === 'magic' && tick % 360 === 0), performance.now());
  }, (4 / PHYSICS.tickHz) * 1000);
}

const meter = new FrameMeter();
const goalScreen: SeatScreen = { x: 0, y: 0, visible: false };
const fps = document.getElementById('fps')!;
fps.hidden = !debug;
let lastFps = 0;
let slowSince: number | null = null;
engine.runRenderLoop(() => {
  meter.frame(performance.now());
  arena.scene.render();
  const goal = arena.goal;
  // Rotulo da meta a direita do pedestal do meio.
  if (goal !== null) arena.project(Math.floor(arena.places.length / 2), PHYSICS.pedestalHalfWidth + 1.4, goal, goalScreen);
  const mode = room ? MODES[room.config.mode] : MODES.RACE;
  hud.update(arena.buffer.next, room, arena.seatScreen, goal === null ? null : goalScreen, goal, mode.finishHoldSeconds, arena.cues);
  // Desce a qualidade uma vez, depois de 3 s seguidos acima de 20 ms (p95). Nunca sobe de volta (sem pisca-pisca).
  if (!forcedQuality && arena.quality === 'high' && meter.samples(1).length) {
    const now = performance.now();
    if (meter.p95(90) > 20) { slowSince ??= now; if (now - slowSince > 3000) { arena.setQuality('low'); meter.reset(); } }
    else slowSince = null;
  }
  if (debug && performance.now() - lastFps > 500) {
    lastFps = performance.now();
    const s = arena.stats();
    fps.textContent = `${s.engine} ${s.quality}  ${meter.fps().toFixed(0)} fps  p95 ${meter.p95().toFixed(1)} ms  draws ${s.drawCalls}  cubos ${s.cubes}`;
  }
});
addEventListener('resize', () => engine.resize());

// Para Playwright (screenshot, fps): so leitura.
/** Menor lado de 1 cubo (1 m) na tela, em px CSS, entre as vagas (leitura na TV). */
function cubePx(): number {
  const a: SeatScreen = { x: 0, y: 0, visible: false }, b: SeatScreen = { x: 0, y: 0, visible: false };
  let min = Infinity;
  for (let i = 0; i < arena.places.length; i++) {
    arena.project(i, 0, 1, a);
    arena.project(i, 0, 2, b);
    min = Math.min(min, Math.hypot(b.x - a.x, b.y - a.y));
  }
  return min;
}
const project = (seat: number, x: number, y: number) => arena.project(seat, x, y, { x: 0, y: 0, visible: false });
Object.assign(window, { __arena: { stats: () => arena.stats(), meter, beam: () => arena.beamVisible, sounds: () => sfx.played, cubePx, project, ready: () => arena.scene.whenReadyAsync() } });

if (demo) { status.textContent = ''; runDemo(demo); }
else connect();
