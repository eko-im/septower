// Arena (TV): conecta em /ws, cria ou assiste a sala e desenha os snapshots. Nunca roda fisica.
// ?engine=webgl forca WebGL2 · ?debug=1 mostra fps · ?demo=lobby|match|magic|results cena fixa sem servidor.
import { isRoomCode, parseServerMsg, type ArenaMsg, type ClientMsg, type ResultRow, type RoomState } from '@septower/shared/net';
import type { MatchSnapshot } from '@septower/shared/view';
import { Sfx } from './audio.js';
import { demoMatch, demoResults, demoRoom } from './demo.js';
import { CHARACTER_COLOR } from './look.js';
import { Arena, createEngine, type SeatScreen } from './scene.js';
import { DIFFICULTIES, MODES, PHYSICS } from './shared.js';
import { Hud, Lobby, Results } from './ui.js';
import { FrameMeter } from './meter.js';

const q = new URLSearchParams(location.search);
const demo = q.get('demo');
const debug = q.get('debug') === '1';
const canvas = document.getElementById('view') as HTMLCanvasElement;
const { engine, kind } = await createEngine(canvas, q.get('engine'));
const arena = new Arena(engine, kind);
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
document.getElementById('ui')!.append(hud.root, lobby.root, resultsUi.root);
// Espectadora tambem destrava o som no primeiro toque.
addEventListener('pointerdown', () => { void sfx.unlock(); }, { once: true });

arena.onEvents = (events) => {
  for (const e of events) {
    if (e.type === 'land') sfx.play('land');
    else if (e.type === 'lost') { sfx.play('lost'); hud.flash(e.seat); }
    else sfx.play('win');
  }
};

function applyRoom(next: RoomState): void {
  const was = room?.phase;
  room = next;
  const c = next.config;
  if (arena.theme !== c.theme) arena.setTheme(c.theme);
  const goal = MODES[c.mode].goalHeight;
  arena.setGoal(Number.isFinite(goal) ? goal : null);
  arena.setSeats(Math.max(1, arena.places.length), DIFFICULTIES[c.difficulty].lockZ);
  if (next.phase === 'playing' && was !== 'playing') arena.reset();
  if (next.phase === 'lobby' && was === 'results') { arena.reset(); results = null; }
  showPhase();
}

function showPhase(): void {
  const phase = room?.phase ?? 'lobby';
  lobby.root.hidden = phase !== 'lobby';
  hud.root.hidden = phase === 'lobby';
  resultsUi.root.hidden = phase !== 'results' || !results;
  if (room) lobby.render(room, host);
  if (results) resultsUi.render(results.winner, results.rows, host);
}

function connect(): void {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  const watch = q.get('room');
  ws.addEventListener('open', () => { status.textContent = ''; send(isRoomCode(watch) ? { t: 'watch', room: watch } : { t: 'create' }); });
  ws.addEventListener('close', () => { status.textContent = 'desconectado do servidor'; });
  ws.addEventListener('message', (e) => {
    const m = parseServerMsg(String(e.data));
    if (!m) return;
    switch (m.t) {
      case 'room': applyRoom(m.state); break;
      case 'role': host = m.role === 'host'; showPhase(); break;
      case 'shapes': arena.addShapes(m.shapes); break;
      case 'snapshot': arena.push(m.snap, performance.now()); break;
      case 'results': results = { winner: m.winner, rows: m.rows }; showPhase(); break;
      case 'error': lobby.error(`servidor: ${m.code}`); break;
      case 'seat': case 'self': break;
      default: { const never: never = m; return never; }
    }
  });
}

function runDemo(which: string): void {
  const n = Number(q.get('seats') ?? 7);
  const dm = demoMatch(n);
  const freeze = q.get('freeze') === '1';
  host = true;
  if (which === 'lobby') { applyRoom(demoRoom('lobby', n)); return; }
  applyRoom(demoRoom('playing', n));
  if (q.get('theme') === 'vek') arena.setTheme('vek');
  arena.addShapes(dm.shapes);
  const start = performance.now();
  // Dois snapshots para a interpolacao ter prev e next.
  arena.push(dm.snapshot(236), start - 34);
  arena.push(dm.snapshot(240), start);
  if (which === 'results') {
    const r = demoResults(dm.snapshot(240), room!);
    results = { winner: r.winner, rows: r.rows };
    room = { ...room!, phase: 'results' };
    showPhase();
    return;
  }
  if (which === 'magic') {
    arena.castBeam(0, n - 3, CHARACTER_COLOR.suleiman, freeze ? 1e9 : 900);
    hud.setCharge(0, true);
    hud.setCharge(5, true);
    hud.flash(n - 3, freeze ? 1e9 : 600);
  }
  if (freeze) return;
  let tick = 240;
  setInterval(() => {
    tick += 4;
    arena.push(dm.snapshot(tick), performance.now());
    if (which === 'magic' && tick % 144 === 0) { arena.castBeam(tick % 7, (tick / 4) % 7, CHARACTER_COLOR.fernando); sfx.play('cast'); }
  }, (4 / PHYSICS.tickHz) * 1000);
}

const meter = new FrameMeter();
const goalScreen: SeatScreen = { x: 0, y: 0, visible: false };
const fps = document.getElementById('fps')!;
fps.hidden = !debug;
let lastFps = 0;
engine.runRenderLoop(() => {
  meter.frame(performance.now());
  arena.scene.render();
  const goal = arena.goal;
  if (goal !== null) arena.project(0, -PHYSICS.pedestalHalfWidth - 0.5, goal, goalScreen);
  const mode = room ? MODES[room.config.mode] : MODES.RACE;
  hud.update(arena.buffer.next, room, arena.seatScreen, goal === null ? null : goalScreen, goal, mode.finishHoldSeconds);
  if (debug && performance.now() - lastFps > 500) {
    lastFps = performance.now();
    const s = arena.stats();
    fps.textContent = `${s.engine}  ${meter.fps().toFixed(0)} fps  p95 ${meter.p95().toFixed(1)} ms  draws ${s.drawCalls}  cubos ${s.cubes}`;
  }
});
addEventListener('resize', () => engine.resize());

// Para Playwright (screenshot, fps): so leitura.
(window as unknown as { __arena: unknown }).__arena = { stats: () => arena.stats(), meter, beam: () => arena.beamVisible, sounds: () => sfx.played };

if (demo) { status.textContent = ''; runDemo(demo); }
else connect();
