// Playtest sem navegador: 1 arena + 7 vagas (2 humanos de script + 5 bots do servidor) no servidor REAL, via WebSocket.
// Tudo que sai daqui e medido na partida. Nada de Math.random: o acaso dos humanos vem do Rng do jogo.
import { PerformanceObserver } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import {
  DIFFICULTIES, Rng, SUPREME, matchRules,
  type CharacterId, type DifficultyId, type ModeId, type ServerMsg, type ThemeId,
} from '@septower/shared';
import type { MatchSnapshot, SelfSnapshot } from '@septower/shared';
import { startServer, type SeptowerServer } from '../../apps/server/src/server.js';

export interface PlaytestOptions {
  mode: ModeId;
  difficulty: DifficultyId;
  theme: ThemeId;
  episode?: 1 | 2 | 3 | 4;
  seed: number;
  /** Personagens dos 2 humanos. Os bots pegam o resto. */
  humans: [CharacterId, CharacterId];
  /** So E2E: meta de altura baixa (m) para acabar rapido. */
  devGoalHeight?: number;
  /** Teto de tempo de parede; passou disso sem `results`, a partida conta como nao terminada. */
  maxSeconds?: number;
}

export interface SeatReport {
  matchIndex: number;
  name: string;
  character: CharacterId | null;
  bot: boolean;
  height: number;
  /** Maior altura vista em qualquer snapshot. */
  maxHeight: number;
  lives: number | null;
  lostBlocks: number;
  landed: number;
  finished: boolean;
  eliminated: boolean;
  casts: number;
  castsLight: number;
  castsDark: number;
  hits: number;
  blockedByShield: number;
  hitsTaken: number;
  /** Fracao do tempo vivo com input travado (lockedTicks ou status-modal; cors conta metade). Mesma regra do balance.test. */
  lockedShare: number;
  /** Parte do travado que veio de magia inimiga (congelar do Bento, modal do Dimas, cors do Otto). */
  enemyLockedShare: number;
}

export interface PlaytestResult {
  label: string;
  options: PlaytestOptions;
  reachedResults: boolean;
  wallSeconds: number;
  matchTicks: number;
  winner: number | null;
  seats: SeatReport[];
  load: { arenas: number; humans: number; bots: number; minActiveSeats: number | null; peakActiveSeats: number };
  /** Erros do servidor por codigo, por cliente. */
  errors: Record<string, number>;
  badTarget: number;
  /**
   * bad_target de corrida (#159): o alvo saiu (eliminado ou terminou) entre o self que o listou e o comando
   * chegar. O servidor avisa o celular, como deve; nao e erro de protocolo e fica fora de `errors`.
   */
  staleBadTarget: number;
  /** Comandos dark mandados pelos humanos com alvo tirado de self.targets. */
  humanDarkSent: number;
  disconnects: string[];
  nanFields: number;
  exceptions: string[];
  /** p50/p99 completos e p99 por segmento na janela final; count e droppedTicks cobrem o cenário inteiro. */
  tick: { p50: number; p99: number; max: number; count: number; window: number; botP99Ms: number; physicsP99Ms: number; droppedTicks: number };
  /** Cada vez que o max do tick subiu: quando, quanto, e o que havia por perto. */
  maxJumps: { atMs: number; matchTick: number; maxMs: number; gcNear: string | null; magicSoFar: number }[];
  gc: { count: number; maxMs: number; totalMs: number };
  arena: { snapshots: number; snapshotBytesAvg: number; snapshotBytesMax: number; msgsPerSec: number; bytesPerSec: number; shapesMsgs: number };
}

type Msg = ServerMsg;

class Client {
  readonly ws: WebSocket;
  readonly inbox: Msg[] = [];
  onMsg: (m: Msg, raw: string) => void = () => {};
  closed: number | null = null;
  constructor(port: number, readonly label: string, private readonly onClose: (label: string, code: number) => void) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.ws.on('message', (d) => {
      const raw = d.toString();
      const m = JSON.parse(raw) as Msg;
      this.inbox.push(m);
      if (this.inbox.length > 64) this.inbox.splice(0, this.inbox.length - 64);
      this.onMsg(m, raw);
    });
    this.ws.on('close', (code) => { this.closed = code; this.onClose(this.label, code); });
  }
  open(): Promise<void> { return new Promise((ok, ko) => { this.ws.once('open', () => ok()); this.ws.once('error', ko); }); }
  send(m: unknown): void { if (this.ws.readyState === this.ws.OPEN) this.ws.send(JSON.stringify(m)); }
  async waitFor<T extends Msg['t']>(t: T, pred: (m: Extract<Msg, { t: T }>) => boolean = () => true, ms = 5000): Promise<Extract<Msg, { t: T }>> {
    const deadline = Date.now() + ms;
    for (;;) {
      const hit = this.inbox.find((m) => m.t === t && pred(m as Extract<Msg, { t: T }>));
      if (hit) return hit as Extract<Msg, { t: T }>;
      if (Date.now() > deadline) throw new Error(`${this.label}: timeout esperando ${t}`);
      await sleep(10);
    }
  }
  close(): void { this.ws.close(); }
}

/**
 * Humano de script: pensa, mexe no maximo 1 casa para cada lado, gira 0..2 vezes, hard drop.
 * Com carga, reage em 0,5..2 s e lanca: dark num alvo de self.targets (70%) ou light.
 */
class HumanBot {
  self: SelfSnapshot | null = null;
  private stop = false;
  private casting = false;
  darkSent = 0;
  /** Alvo do ultimo dark mandado; o servidor responde bad_target na hora, antes do proximo cast. */
  lastDark: number | null = null;
  /** Ticks em que o humano ficou parado esperando a torre firmar acima da meta. */
  holdingFor = 0;
  constructor(
    private readonly c: Client, private readonly rng: Rng, private readonly axes: readonly ('x' | 'y' | 'z')[],
    private readonly character: CharacterId, private readonly goal: number,
  ) {}

  onSelf(s: SelfSnapshot): void {
    this.self = s;
    if (s.magic.charge > 0 && !this.casting) {
      this.casting = true;
      void sleep(500 + this.rng.int(1500)).then(() => this.cast());
    }
  }

  private cast(): void {
    const s = this.self;
    this.casting = false;
    if (this.stop || !s || s.magic.charge < 1) return;
    const darkOnly = this.character === 'dorval';
    const wantDark = darkOnly || this.rng.next() < 0.7;
    if (wantDark && s.targets.length > 0) {
      this.darkSent++;
      this.lastDark = s.targets[this.rng.int(s.targets.length)]!;
      this.c.send({ t: 'cmd', cmd: { t: 'magic', side: 'dark', target: this.lastDark } });
    } else if (!darkOnly) {
      this.c.send({ t: 'cmd', cmd: { t: 'magic', side: 'light' } });
    }
  }

  async play(): Promise<void> {
    while (!this.stop) {
      await sleep(300 + this.rng.int(600)); // pensa
      // Acima da meta do RACE, gente para de soltar peca e espera os 3 s de torre parada.
      if (this.self && this.self.height >= this.goal) { this.holdingFor++; continue; }
      const dx = this.rng.int(3) - 1;
      if (dx !== 0) { this.c.send({ t: 'cmd', cmd: { t: 'move', dx, dz: 0 } }); await sleep(120); }
      const turns = this.rng.int(3);
      for (let i = 0; i < turns && !this.stop; i++) {
        this.c.send({ t: 'cmd', cmd: { t: 'rotate', axis: this.axes[this.rng.int(this.axes.length)]!, dir: this.rng.next() < 0.5 ? 1 : -1 } });
        await sleep(120);
      }
      if (this.stop) return;
      this.c.send({ t: 'cmd', cmd: { t: 'hard' } });
      await sleep(400);
    }
  }

  halt(): void { this.stop = true; }
}

/** Numero que veio null/nao-numero do JSON = NaN ou Infinity no servidor. */
function badNumbers(snap: MatchSnapshot): number {
  let bad = 0;
  const chk = (v: unknown) => { if (typeof v !== 'number' || !Number.isFinite(v)) bad++; };
  for (const s of snap.seats) {
    chk(s.height); chk(s.lostBlocks); chk(s.lockedTicks);
    if (s.lives !== null) chk(s.lives);
    for (const b of s.bodies) { chk(b.pos.x); chk(b.pos.y); chk(b.pos.z); chk(b.rot.x); chk(b.rot.y); chk(b.rot.z); chk(b.rot.w); }
  }
  return bad;
}

export async function runPlaytest(o: PlaytestOptions): Promise<PlaytestResult> {
  const label = `${o.mode}/${o.difficulty}/${o.theme}`;
  const maxSeconds = o.maxSeconds ?? 300;
  const exceptions: string[] = [];
  const onExc = (e: unknown) => { exceptions.push(String((e as Error)?.stack ?? e).slice(0, 300)); };
  process.on('uncaughtException', onExc);
  process.on('unhandledRejection', onExc);
  // Tudo que abre aqui fecha no finally: se um waitFor estoura no lobby, nada fica pendurado (servidor, sockets, listeners).
  let server: SeptowerServer | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  const clients: Client[] = [];
  const humans: HumanBot[] = [];
  let obs: PerformanceObserver | undefined;
  try {

  const gcs: { start: number; dur: number; kind: number }[] = [];
  obs = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) gcs.push({ start: e.startTime, dur: e.duration, kind: (e as unknown as { detail?: { kind?: number } }).detail?.kind ?? -1 });
  });
  obs.observe({ entryTypes: ['gc'] });

  server = await startServer({
    port: 0, host: '127.0.0.1', publicUrl: 'http://playtest.local', staticDirs: { arena: '.', play: '.' }, matchSeed: o.seed,
    ...(o.devGoalHeight !== undefined ? { devGoalHeight: o.devGoalHeight } : {}),
  });

  const disconnects: string[] = [];
  let playing = false;
  const onClose = (who: string, code: number) => { if (playing) disconnects.push(`${who}:${code}`); };
  const errors: Record<string, number> = {};
  const countErr = (who: string) => (m: Msg) => { if (m.t === 'error') errors[`${who}:${m.code}`] = (errors[`${who}:${m.code}`] ?? 0) + 1; };
  /** bad_target dos humanos, classificado no fim contra o ultimo snapshot (vaga fora nao volta). */
  const badTargets: { who: string; target: number | null }[] = [];

  const port = server.port;
  const arena = new Client(port, 'arena', onClose);
  clients.push(arena);
  await arena.open();
  arena.send({ t: 'create' });
  const code = (await arena.waitFor('room')).state.code;
  arena.send({ t: 'config', config: { mode: o.mode, difficulty: o.difficulty, episode: o.episode ?? 1, theme: o.theme, bots: 5 } });

  const rng = new Rng(o.seed);
  const axes = DIFFICULTIES[o.difficulty].rotationAxes;
  for (const [i, character] of o.humans.entries()) {
    const c = new Client(port, `human${i}`, onClose);
    clients.push(c);
    await c.open();
    c.send({ t: 'join', room: code, name: `humano ${i + 1}` });
    await c.waitFor('seat');
    c.send({ t: 'pick', character });
    c.send({ t: 'ready', on: true });
    await c.waitFor('room', (m) => m.state.seats.some((s) => s.name === `humano ${i + 1}` && s.ready));
    const h = new HumanBot(c, new Rng(rng.int(2 ** 31)), axes, character, o.devGoalHeight ?? matchRules(o.mode, o.difficulty).goalHeight);
    const errCount = countErr(`human${i}`);
    c.onMsg = (m) => {
      if (m.t === 'error' && m.code === 'bad_target') badTargets.push({ who: `human${i}`, target: h.lastDark });
      else errCount(m);
      if (m.t === 'self') h.onSelf(m.seat);
    };
    humans.push(h);
  }

  // Estado medido na arena.
  const arenaErr = countErr('arena');
  let snapshots = 0, snapBytes = 0, snapMax = 0, arenaMsgs = 0, arenaBytes = 0, shapesMsgs = 0, nanFields = 0, magicSoFar = 0;
  let minActiveSeats: number | null = null;
  let peakActiveSeats = 0;
  let last: MatchSnapshot | null = null;
  const per = new Map<number, { landed: number; cast: number; light: number; dark: number; hit: number; blocked: number; alive: number; locked: number; enemyLocked: number; enemyUntil: number; bentoUntil: number; maxHeight: number; taken: number }>();
  let roomState: Extract<Msg, { t: 'room' }>['state'] | null = null;
  const seatOf = (i: number) => {
    let s = per.get(i);
    if (!s) { s = { landed: 0, cast: 0, light: 0, dark: 0, hit: 0, blocked: 0, alive: 0, locked: 0, enemyLocked: 0, enemyUntil: -1, bentoUntil: -1, maxHeight: 0, taken: 0 }; per.set(i, s); }
    return s;
  };
  // Mesma regra do dark do Bento em sim.ts: 1 s no 3D (N3).
  const bentoTicks = Math.round((DIFFICULTIES[o.difficulty].lockZ ? SUPREME.bento.freezeSeconds : SUPREME.bento.freezeSeconds3D) * 120);
  let results: Extract<Msg, { t: 'results' }> | null = null;
  const endScenario = new AbortController();
  arena.onMsg = (m, raw) => {
    arenaErr(m);
    if (m.t === 'room') roomState = m.state;
    if (!playing) return;
    arenaMsgs++;
    arenaBytes += raw.length;
    if (m.t === 'shapes') shapesMsgs++;
    if (m.t === 'results') { results = m; endScenario.abort(); }
    if (m.t !== 'snapshot') return;
    snapshots++;
    snapBytes += raw.length;
    snapMax = Math.max(snapMax, raw.length);
    const snap = m.snap;
    nanFields += badNumbers(snap);
    // Cada snapshot cobre 4 ticks (30 Hz).
    const span = last ? snap.tick - last.tick : 4;
    for (const e of snap.events) {
      const s = seatOf(e.from);
      if (e.type === 'land') s.landed++;
      if (e.type === 'cast') { s.cast++; magicSoFar++; if (e.side === 'light') s.light++; else s.dark++; }
      if (e.type === 'hit') {
        s.hit++;
        if (e.to !== undefined) seatOf(e.to).taken++;
        if (e.to !== undefined && e.character === 'bento') seatOf(e.to).bentoUntil = e.tick + bentoTicks;
      }
      if (e.type === 'blocked') s.blocked++;
    }
    let active = 0;
    for (const seat of snap.seats) {
      seatOf(seat.index).maxHeight = Math.max(seatOf(seat.index).maxHeight, seat.height);
      if (seat.finished || seat.eliminated) continue;
      active++;
      const s = seatOf(seat.index);
      s.alive += span;
      const modal = seat.effects.some((f) => f.id === 'status-modal');
      const cors = seat.effects.some((f) => f.id === 'cors');
      const lock = seat.lockedTicks > 0 || modal ? 1 : cors ? 0.5 : 0;
      s.locked += lock * span;
      // Inimiga: modal (Dimas dark), cors (Otto dark) ou congelamento dentro da janela de um hit do Bento.
      const enemy = modal ? 1 : seat.lockedTicks > 0 && snap.tick <= s.bentoUntil ? 1 : cors ? 0.5 : 0;
      s.enemyLocked += enemy * span;
    }
    if (snap.winner === null) {
      minActiveSeats = minActiveSeats === null ? active : Math.min(minActiveSeats, active);
      peakActiveSeats = Math.max(peakActiveSeats, active);
    }
    last = snap;
  };

  // Max do tick do servidor: amostra a cada 100 ms e guarda cada subida.
  const droppedBeforeStart = server.stats().droppedTicks;
  const t0 = performance.now();
  const maxJumps: PlaytestResult['maxJumps'] = [];
  let seenMax = 0;
  const live = server;
  poll = setInterval(() => {
    const maxMs = live.tickMaxMs();
    if (maxMs > seenMax) {
      seenMax = maxMs;
      const now = performance.now();
      const near = gcs.filter((g) => g.start > now - 150 && g.start <= now);
      const big = near.sort((a, b) => b.dur - a.dur)[0];
      maxJumps.push({ atMs: Math.round(now - t0), matchTick: last?.tick ?? 0, maxMs: +maxMs.toFixed(3), gcNear: big ? `kind ${big.kind} ${big.dur.toFixed(1)} ms` : null, magicSoFar });
    }
  }, 100);

  playing = true;
  arena.send({ t: 'start' });
  const plays = humans.map((h) => h.play());
  try { await sleep(maxSeconds * 1000, undefined, { signal: endScenario.signal }); }
  catch (e) { if (!endScenario.signal.aborted) throw e; }
  playing = false;
  clearInterval(poll);
  const wallSeconds = (performance.now() - t0) / 1000;
  const st = server.stats();
  for (const h of humans) h.halt();
  await Promise.all(plays);

  const res = results as Extract<Msg, { t: 'results' }> | null;
  const finalSnap = last as MatchSnapshot | null;
  // Alvo que ja saiu da partida no fim (eliminado ou terminou) = corrida entre self e cmd. O resto e erro.
  const gone = (i: number | null) => { const fs = i === null ? undefined : finalSnap?.seats[i]; return !!fs && (fs.eliminated || fs.finished); };
  let staleBadTarget = 0;
  for (const b of badTargets) {
    if (gone(b.target)) staleBadTarget++;
    else errors[`${b.who}:bad_target`] = (errors[`${b.who}:bad_target`] ?? 0) + 1;
  }
  // Sem results (teto de tempo), as vagas saem do ultimo snapshot da arena e do lobby.
  const lobby = (roomState as Extract<Msg, { t: 'room' }>['state'] | null)?.seats ?? [];
  const rows = res ? res.rows : (finalSnap?.seats ?? []).map((fs) => {
    const info = lobby.find((x) => x.matchIndex === fs.index);
    return { matchIndex: fs.index, name: info?.name ?? `vaga ${fs.index}`, character: fs.character, bot: info?.bot ?? false,
      height: fs.height, lostBlocks: fs.lostBlocks, finished: fs.finished, eliminated: fs.eliminated, magicCast: seatOf(fs.index).cast, magicTaken: seatOf(fs.index).taken };
  });
  const seats: SeatReport[] = rows.map((r) => {
    const s = seatOf(r.matchIndex);
    const fs = finalSnap?.seats[r.matchIndex];
    return {
      matchIndex: r.matchIndex, name: r.name, character: r.character, bot: r.bot,
      height: r.height, maxHeight: +s.maxHeight.toFixed(2), lives: fs?.lives ?? null, lostBlocks: r.lostBlocks, landed: s.landed,
      finished: r.finished, eliminated: r.eliminated,
      casts: r.magicCast, castsLight: s.light, castsDark: s.dark, hits: s.hit, blockedByShield: s.blocked, hitsTaken: r.magicTaken,
      lockedShare: s.alive ? s.locked / s.alive : 0,
      enemyLockedShare: s.alive ? s.enemyLocked / s.alive : 0,
    };
  });

  const gcDur = gcs.map((g) => g.dur);
  return {
    label, options: o, reachedResults: res !== null, wallSeconds,
    matchTicks: finalSnap?.tick ?? 0, winner: res?.winner ?? null, seats, errors,
    load: { arenas: snapshots > 0 ? 1 : 0, humans: humans.length, bots: seats.filter((s) => s.bot).length, minActiveSeats, peakActiveSeats },
    badTarget: Object.entries(errors).filter(([k]) => k.endsWith(':bad_target')).reduce((a, [, v]) => a + v, 0),
    staleBadTarget,
    humanDarkSent: humans.reduce((a, h) => a + h.darkSent, 0),
    disconnects, nanFields, exceptions,
    tick: {
      p50: st.tickP50Ms, p99: st.tickP99Ms, max: Math.max(seenMax, st.tickMaxMs), count: st.ticks, window: st.tickSamples,
      botP99Ms: st.tickBotP99Ms, physicsP99Ms: st.tickPhysicsP99Ms, droppedTicks: st.droppedTicks - droppedBeforeStart,
    },
    maxJumps,
    gc: { count: gcs.length, maxMs: +Math.max(0, ...gcDur).toFixed(2), totalMs: +gcDur.reduce((a, b) => a + b, 0).toFixed(1) },
    arena: {
      snapshots, snapshotBytesAvg: snapshots ? Math.round(snapBytes / snapshots) : 0, snapshotBytesMax: snapMax,
      msgsPerSec: +(arenaMsgs / wallSeconds).toFixed(1), bytesPerSec: Math.round(arenaBytes / wallSeconds), shapesMsgs,
    },
  };
  } finally {
    for (const h of humans) h.halt();
    if (poll) clearInterval(poll);
    obs?.disconnect();
    for (const c of clients) c.close();
    if (server) await server.close();
    process.off('uncaughtException', onExc);
    process.off('unhandledRejection', onExc);
  }
}
