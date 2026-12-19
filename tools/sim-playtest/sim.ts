// Playtest SIMULADO: 3 a 7 "pessoas" no servidor REAL, via WebSocket, + 1 arena (a TV) que mede.
// Nao sao humanos. Sao bots com reacao, ritmo de polegar, erro e distracao de gente (profiles.ts).
// Cada pessoa olha a TV (snapshot da arena) e o proprio celular (`self`), como no sofa,
// e mira com o mesmo planejador do bot do servidor (bestPlacement), lido so do que a TV mostra.
// Acaso so pelo Rng do jogo com seed fixa. Relogio do jogo, nao de parede (#91): o servidor so anda em `step`,
// as pessoas esperam no SimClock, e cada passo fecha com ping/pong em todo socket. Mesma seed = mesma saida.
import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import {
  DIFFICULTIES, PHYSICS, ROSTER, Rng, bestPlacement, matchRules,
  type CharacterId, type DifficultyId, type EpisodeId, type Match, type ModeId, type SeatState, type ServerMsg,
} from '@septower/shared';
import type { BodyShape, BodySnapshot, Cell, MatchSnapshot, SelfSnapshot } from '@septower/shared';
import { PROFILES, skillMix, type Profile, type SkillId } from './profiles.js';

export interface SimOptions {
  mode: ModeId;
  difficulty: DifficultyId;
  episode: EpisodeId;
  seats: 3 | 5 | 7;
  seed: number;
  /** Sessao a que a rodada pertence (run.ts: mesmo modo, dificuldade, vagas e seed base, todos os episodios). */
  session?: string;
  /** Teto em s de jogo (relogio do sim, #91). Sem `results` ate la, a partida conta como nao terminada. */
  maxSeconds?: number;
  /** Quebra de proposito: ninguem lanca magia. */
  noCast?: boolean;
  /** So para o smoke: meta baixa no RACE. */
  devGoalHeight?: number;
  /** R10: liga a serie do lobby (ep. 1..4 seguidos); roda ate o placar final. */
  series?: boolean;
}

export interface SimSeat {
  matchIndex: number;
  character: CharacterId | null;
  skill: SkillId;
  /** Pecas nascidas: o contador do sim (snapshot piecesSpawned). Contar ids de corpo somava o Hold e as trocas de magia. */
  spawned: number;
  lostBlocks: number;
  /** Ids de corpo que a TV viu nesta vaga. Maior que `spawned` quando o Hold ou uma troca de magia (Lia, Rita) troca o corpo. */
  bodiesSeen: number;
  height: number;
  finished: boolean;
  eliminated: boolean;
  /** s ate ser eliminado (SURVIVAL/PUZZLE), null se ficou ate o fim. */
  eliminatedAtS: number | null;
  casts: number;
  hits: number;
  lockedShare: number;
  taps: number;
  misplays: number;
  idles: number;
  /** R11: pecas em que a pessoa esperou a torre parar antes de soltar (so RACE). */
  settles: number;
  /** R12: pecas "sem pensar" em que a pessoa olhou o topo da torre (so RACE). */
  looks: number;
}

export interface SimResult {
  label: string;
  options: SimOptions;
  reachedResults: boolean;
  matchSeconds: number;
  /** R10, so com `series`: s de jogo do start ao placar final (episodios + intervalos); null se nao fechou. */
  seriesSeconds?: number | null;
  /** R10, so com `series`: episodios que chegaram a resultado. */
  seriesEpisodes?: number;
  /** R11, so com `series`: s de jogo de cada episodio (do inicio dele ao resultado, sem intervalo). */
  seriesEpisodeSeconds?: number[];
  /** RACE: s ate a primeira torre fechar a meta. */
  raceFinishS: number | null;
  winner: number | null;
  winnerCharacter: CharacterId | null;
  seats: SimSeat[];
  leadChanges: number;
  comebacks: number;
  /** Hit dark no lider seguido de troca de lider em ate 5 s. */
  leadChangingHits: number;
  /** Latencia so dos passos confirmados (TV mostrou o deslocamento). `expired`: sem confirmacao em 500 ms ou peca trocou (parede, colisao, pouso), fora do p99.
   *  `locked`: passo dado com a vaga travada na TV (lockedTicks ou status-modal); o jogo descarta o comando por regra, fora do p99. */
  latencyMs: { n: number; expired: number; locked: number; p50: number; p99: number };
  tickP99Ms: number;
  /** p50, max e amostras do tick no servidor (janela do server.stats). */
  tick: { p50: number; max: number; samples: number };
  errors: Record<string, number>;
  exceptions: string[];
  snapshots: number;
}

const HZ = PHYSICS.tickHz;
const tick = () => new Promise<void>((ok) => setImmediate(ok));

/**
 * Tempo do jogo para as pessoas (#91). Antes: sleep/performance.now de parede, e o tick em que o toque caia
 * dependia da carga do host (0/36 rodadas iguais). Timer vence em ordem (hora, ordem de criacao), um por vez.
 */
export class SimClock {
  ms = 0;
  private seq = 0;
  private readonly timers: { at: number; seq: number; ok: () => void }[] = [];
  now(): number { return this.ms; }
  sleep(ms: number): Promise<void> { return new Promise((ok) => { this.timers.push({ at: this.ms + Math.max(0, ms), seq: this.seq++, ok }); }); }
  private next(): number {
    let b = -1;
    for (let i = 0; i < this.timers.length; i++) { const t = this.timers[i]!, m = this.timers[b]; if (!m || t.at < m.at || (t.at === m.at && t.seq < m.seq)) b = i; }
    return b;
  }
  /** Vence os timers ate `t`; cada continuacao roda inteira (microtasks) antes do proximo. */
  async advanceTo(t: number): Promise<void> {
    for (let i = this.next(); i >= 0 && this.timers[i]!.at <= t; i = this.next()) {
      const [x] = this.timers.splice(i, 1);
      this.ms = Math.max(this.ms, x!.at);
      x!.ok();
      await tick();
    }
    this.ms = Math.max(this.ms, t);
  }
  /** Fim: vence tudo, para os loops que olham `stop` sairem. */
  async drain(): Promise<void> { await tick(); for (let i = this.next(); i >= 0; i = this.next()) await this.advanceTo(this.timers[i]!.at); }
}

class Client {
  readonly ws: WebSocket;
  readonly inbox: ServerMsg[] = [];
  onMsg: (m: ServerMsg) => void = () => {};
  /** Em passo travado o que sai espera `flush`: ordem fixa entre sockets e tudo antes do `step`. */
  lockstep = false;
  private outbox: string[] = [];
  constructor(port: number) { this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`); this.ws.on('message', (d) => { const m = JSON.parse(d.toString()) as ServerMsg; this.inbox.push(m); if (this.inbox.length > 64) this.inbox.shift(); this.onMsg(m); }); }
  open(): Promise<void> { return new Promise((ok, ko) => { this.ws.once('open', () => ok()); this.ws.once('error', ko); }); }
  send(m: unknown): void { if (this.lockstep) this.outbox.push(JSON.stringify(m)); else if (this.ws.readyState === this.ws.OPEN) this.ws.send(JSON.stringify(m)); }
  /** Pong volta depois de tudo que o servidor mandou antes e depois de ele tratar tudo que mandamos antes. */
  ping(): Promise<void> { return this.ws.readyState !== this.ws.OPEN ? Promise.resolve() : new Promise((ok) => { this.ws.once('pong', () => ok()); this.ws.ping(); }); }
  async flush(): Promise<void> { if (!this.outbox.length) return; const out = this.outbox; this.outbox = []; for (const d of out) if (this.ws.readyState === this.ws.OPEN) this.ws.send(d); await this.ping(); }
  async waitFor<T extends ServerMsg['t']>(t: T, pred: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true, ms = 5000): Promise<Extract<ServerMsg, { t: T }>> {
    const end = Date.now() + ms;
    for (;;) {
      const hit = this.inbox.find((m) => m.t === t && pred(m as Extract<ServerMsg, { t: T }>));
      if (hit) return hit as Extract<ServerMsg, { t: T }>;
      if (Date.now() > end) throw new Error(`timeout esperando ${t}`);
      await sleep(10);
    }
  }
  close(): void { this.ws.close(); }
}

const qrot = (q: { x: number; y: number; z: number; w: number }, v: { x: number; y: number; z: number }) => {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y, iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x, iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x };
};

/** O que a TV mostra: ultimo snapshot e as formas dos corpos. */
export class Tv {
  snap: MatchSnapshot | null = null;
  readonly shapes = new Map<number, readonly Cell[]>();
  /** Por vaga: ids vistos que ainda nao pousaram. Cada evento `land` pousa o mais velho (1 peca ativa por vez). */
  private readonly flying = new Map<number, number[]>();
  update(snap: MatchSnapshot): void {
    this.snap = snap;
    for (const s of snap.seats) {
      const present = new Set(s.bodies.map((b) => b.id));
      const known = (this.flying.get(s.index) ?? []).filter((id) => present.has(id));
      const seen = this.seen.get(s.index) ?? new Set<number>();
      for (const b of s.bodies) if (!seen.has(b.id)) { seen.add(b.id); known.push(b.id); }
      this.seen.set(s.index, seen);
      known.sort((a, b) => a - b);
      for (const e of snap.events) if (e.type === 'land' && e.from === s.index) known.shift();
      this.flying.set(s.index, known);
    }
  }
  private readonly seen = new Map<number, Set<number>>();
  /** Ids de corpo vistos na vaga desde o ultimo reset. */
  seenCount(index: number): number { return this.seen.get(index)?.size ?? 0; }
  /** R10: partida nova na mesma sala (serie) recomeca os ids dos corpos; sem isto a TV acha que ja viu a peca. */
  reset(): void {
    this.snap = null;
    this.shapes.clear();
    this.flying.clear();
    this.seen.clear();
  }
  /** Peca ativa: o id mais novo que ainda nao pousou. shortcut: a ponte do Otto conta como peca uma vez; trocar por id da ativa no protocolo se pesar. */
  active(seat: number): BodySnapshot | null {
    const id = this.flying.get(seat)?.at(-1);
    return id === undefined ? null : (this.snap?.seats[seat]?.bodies.find((b) => b.id === id) ?? null);
  }
}

/** Vaga travada na TV: o jogo descarta mover/girar (sim.ts apply). */
const lockedOnTv = (s: MatchSnapshot['seats'][number] | undefined) => !!s && (s.lockedTicks > 0 || s.effects.some((f) => f.id === 'status-modal'));

/**
 * Latencia de passo: toque de mover -> primeiro snapshot da TV com a peca deslocada.
 * Um toque dado com a vaga travada e descartado pelo servidor; o deslocamento que a TV mostra
 * depois e de um toque seguinte. Sem esta regra, a trava inteira (ate 500 ms) entrava como latencia
 * (medido: todo passo > 60 ms no p99 era um toque travado confirmado pelo toque seguinte).
 * R7 (#33): sob cors/context-switch o toque pode sumir. Se a pessoa ja tocou de novo e o toque
 * velho nao andou, o proximo passo pode ser de qualquer um dos dois: o velho sai do p99 (locked).
 * Medido: esse toque recebia o passo do seguinte (129-383 ms no p99).
 * R12 (#33): o mesmo vale sem efeito. Um mover que bate na torre ou na parede nao anda e o jogo
 * recusa na hora; o toque velho ganhava o passo do seguinte (148-367 ms no p99). Todo toque velho
 * da mesma vaga e peca sai do p99 quando vem um toque novo; o toque novo segue medido.
 * shortcut: um toque lento (> intervalo entre toques, >= 125 ms) tambem sai do p99; trocar
 * por um ack do servidor por toque se o jogo passar a mandar um.
 */
export class LatencyMeter {
  readonly samples: number[] = [];
  expired = 0;
  locked = 0;
  private readonly pending: { seat: number; id: number; x0: number; z0: number; t0: number }[] = [];
  constructor(private readonly tv: Tv, private readonly windowMs = 500) {}
  sent(seat: number, id: number, x0: number, z0: number, t0: number): void {
    const s = this.tv.snap?.seats[seat];
    if (lockedOnTv(s)) { this.locked++; return; }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const pe = this.pending[i]!;
      if (pe.seat === seat && pe.id === id) { this.locked++; this.pending.splice(i, 1); }
    }
    this.pending.push({ seat, id, x0, z0, t0 });
  }
  /** Chamar depois de `tv.update` a cada snapshot. */
  onSnapshot(now: number): void {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const pe = this.pending[i]!;
      const a = this.tv.active(pe.seat);
      if (!a || a.id !== pe.id || now - pe.t0 > this.windowMs) { this.expired++; this.pending.splice(i, 1); continue; }
      if (Math.abs(a.pos.x - pe.x0) > 0.25 || Math.abs(a.pos.z - pe.z0) > 0.25) { this.samples.push(now - pe.t0); this.pending.splice(i, 1); continue; }
      // Trava chegou depois do toque e antes do deslocamento: o toque pode ter sido descartado.
      if (lockedOnTv(this.tv.snap?.seats[pe.seat])) { this.locked++; this.pending.splice(i, 1); continue; }
    }
  }
}

const range = (rng: Rng, [a, b]: [number, number]) => a + rng.int(b - a + 1);

/**
 * R11 (#33): gente olha a torre balancar e so solta quando ela para. O bot soltava em cima da torre
 * ainda mexendo: na RACE, 91% dos blocos perdidos eram da torre (nao a peca nova), quase todos em
 * avalanche logo depois de outro pouso. Esperar ate 4 s (passos de 100 ms, parada = nenhum bloco
 * andou 5 mm) baixou a perda da RACE de 36-47% para 23-34% (6 seeds, reports/septower-r11-race-loss.md).
 */
export const SETTLE = { pollMs: 100, maxPolls: 40, still: 0.005 } as const;

/** Maior deslocamento (x, y ou z, m) de um corpo da vaga entre dois snapshots; ignora `skip` (a peca ativa). */
export function towerShift(a: readonly BodySnapshot[], b: readonly BodySnapshot[], skip: number): number {
  const before = new Map(a.filter((x) => x.id !== skip).map((x) => [x.id, x.pos] as const));
  let max = 0;
  for (const x of b) {
    const p = before.get(x.id);
    if (p) max = Math.max(max, Math.abs(x.pos.x - p.x), Math.abs(x.pos.y - p.y), Math.abs(x.pos.z - p.z));
  }
  return max;
}

/** Gente mira no lider: o alvo valido mais alto que a TV mostra. null sem alvo. */
export function darkTarget(targets: readonly number[], snap: MatchSnapshot | null): number | null {
  if (targets.length === 0) return null;
  return snap ? [...targets].sort((a, b) => (snap.seats[b]?.height ?? 0) - (snap.seats[a]?.height ?? 0))[0]! : targets[0]!;
}

/** Uma "pessoa": ve peca nova, reage, gira, anda, solta; erra, se distrai, lanca magia com atraso. */
export class Person {
  self: SelfSnapshot | null = null;
  stop = false;
  taps = 0; misplays = 0; idles = 0; settles = 0; looks = 0;
  private lastTap = 0;
  private casting = false;
  constructor(
    private readonly c: Client, private readonly tv: Tv, private readonly rng: Rng, readonly p: Profile,
    private readonly difficulty: DifficultyId, private readonly goal: number, private readonly noCast: boolean,
    private readonly onMove: (seat: number, activeId: number, x0: number, z0: number) => void,
    private readonly clock: SimClock,
    /** R11: so a RACE espera a torre parar. shortcut: SURVIVAL/PUZZLE ficam como estavam (pedido da R11); ligar la numa rodada propria. */
    private readonly settle = false,
    /** R12: so na RACE a peca "sem pensar" olha o topo da torre (aimSloppy). */
    private readonly lookSloppy = false,
  ) {}
  private sleep(ms: number): Promise<void> { return this.clock.sleep(ms); }

  /** Um polegar so: magia e movimento passam pela mesma fila, entao o teto de toques vale para os dois. */
  private queue: Promise<void> = Promise.resolve();
  /** `cmd` como funcao: resolvida na hora do toque (o alvo da magia sai do `self` mais novo, nao do de quando entrou na fila). */
  tap(cmd: unknown): Promise<void> {
    const run = async () => {
      const wait = this.lastTap + 1000 / this.p.tapsPerSec - this.clock.now();
      if (wait > 0) await this.sleep(wait);
      const c = typeof cmd === 'function' ? (cmd as () => unknown)() : cmd;
      if (c === null || this.stop) return;
      this.c.send({ t: 'cmd', cmd: c });
      this.lastTap = this.clock.now();
      this.taps++;
    };
    this.queue = this.queue.then(run);
    return this.queue;
  }

  onSelf(s: SelfSnapshot): void {
    this.self = s;
    if (this.noCast || this.casting || s.magic.charge < 1) return;
    this.casting = true;
    if (this.rng.next() < this.p.castSkip) { void this.sleep(5000).then(() => { this.casting = false; }); return; }
    void this.sleep(range(this.rng, this.p.castMs)).then(() => this.cast());
  }

  cast(): void {
    this.casting = false;
    const s = this.self;
    if (this.stop || !s || s.magic.charge < 1) return;
    const darkOnly = s.character === 'dorval';
    if ((darkOnly || this.rng.next() < this.p.darkShare) && s.targets.length > 0) {
      // O toque pode esperar na fila do polegar; o alvo sai do `self` mais novo, como o celular,
      // que so mostra alvos validos. Sem alvo valido na hora: a pessoa nao lanca.
      void this.tap(() => {
        const t = darkTarget(this.self?.targets ?? [], this.tv.snap);
        return t === null ? null : { t: 'magic', side: 'dark', target: t };
      });
    } else if (!darkOnly) void this.tap({ t: 'magic', side: 'light' });
  }

  private plan(seatIdx: number, active: BodySnapshot, rotate = true) {
    const snap = this.tv.snap!;
    const bodies = snap.seats[seatIdx]!.bodies.filter((b) => b.id !== active.id);
    const cellsOf = (b: BodySnapshot) => this.tv.shapes.get(b.id) ?? [];
    const fakeMatch = {
      difficulty: rotate ? DIFFICULTIES[this.difficulty] : { ...DIFFICULTIES[this.difficulty], rotationAxes: [] },
      cellCenters: (b: BodySnapshot) => cellsOf(b).map(([x, y, z]) => { const p = qrot(b.rot, { x, y, z }); return { x: b.pos.x + p.x, y: b.pos.y + p.y, z: b.pos.z + p.z }; }),
    } as unknown as Match;
    const fakeSeat = { active: { cells: cellsOf(active) }, landed: bodies, originX: 0 } as unknown as SeatState;
    return bestPlacement(fakeMatch, fakeSeat);
  }

  /**
   * R12 (#33): peca "sem pensar". Antes a pessoa soltava numa coluna sorteada, com giro sorteado, sem olhar a TV:
   * na RACE Sexta o novato perdia 55-56% (seeds 1-2). Gente com pressa nao gira, mas ve o topo da torre e solta
   * onde a peca assenta: 32% (reports/septower-r12-race-novice.md). shortcut: so na RACE (pedido da R12); SURVIVAL/PUZZLE
   * seguem com a coluna sorteada (null), ligar la numa rodada propria.
   */
  aimSloppy(seatIdx: number, active: BodySnapshot) {
    if (!this.lookSloppy) return null;
    this.looks++;
    return this.plan(seatIdx, active, false);
  }

  /** Espera a torre da vaga parar (SETTLE), olhando a TV. */
  async waitStill(seat: number, activeId: number): Promise<void> {
    const bodies = () => this.tv.snap?.seats[seat]?.bodies ?? [];
    for (let i = 0; i < SETTLE.maxPolls && !this.stop; i++) {
      // A peca pousou sozinha e veio outra: para de esperar, o play() cuida da nova (Codex, PR #96).
      if (this.tv.active(seat)?.id !== activeId) return;
      const a = bodies();
      await this.sleep(SETTLE.pollMs);
      if (towerShift(a, bodies(), activeId) < SETTLE.still) return;
      if (i === 0) this.settles++;
    }
  }

  /** Ultima peca tratada; -1 de novo a cada partida (serie: os ids recomecam). */
  lastPiece = -1;

  async play(): Promise<void> {
    const axes = DIFFICULTIES[this.difficulty].rotationAxes;
    while (!this.stop) {
      await this.sleep(20);
      const s = this.self;
      if (!s || s.finished || s.eliminated) continue;
      const active = this.tv.active(s.index);
      if (!active || active.id === this.lastPiece || !this.tv.shapes.has(active.id)) continue;
      this.lastPiece = active.id;
      await this.sleep(range(this.rng, this.p.reactMs));
      if (this.rng.next() < this.p.idle) { this.idles++; await this.sleep(range(this.rng, this.p.idleMs)); }
      // Acima da meta: espera a torre firmar, como gente faz.
      if ((this.tv.snap?.seats[s.index]?.height ?? 0) >= this.goal) continue;
      const plan = this.rng.next() < this.p.sloppy ? this.aimSloppy(s.index, active) : this.plan(s.index, active);
      const misplay = this.rng.next() < this.p.misplay ? this.rng.int(3) : -1;
      if (misplay >= 0) this.misplays++;
      const rot = plan ? [...plan.path] : Array.from({ length: this.rng.int(3) }, () => ({ t: 'rotate', axis: axes[this.rng.int(axes.length)]!, dir: 1 }));
      if (misplay === 0) rot.push({ t: 'rotate', axis: axes[this.rng.int(axes.length)]!, dir: this.rng.next() < 0.5 ? 1 : -1 });
      for (const r of rot) { if (this.stop) return; await this.tap(r); }
      const targetX = plan ? plan.x + (misplay === 1 ? (this.rng.next() < 0.5 ? 0.5 : -0.5) : 0) : (this.rng.int(5) - 2) * 0.5;
      const targetZ = plan && !DIFFICULTIES[this.difficulty].lockZ ? plan.z : null;
      for (let step = 0; step < 16 && !this.stop; step++) {
        const a = this.tv.active(s.index);
        if (!a || a.id !== active.id) break;
        const dx = Math.round((targetX - a.pos.x) / PHYSICS.gridStep);
        const dz = targetZ === null ? 0 : Math.round((targetZ - a.pos.z) / PHYSICS.gridStep);
        if (dx === 0 && dz === 0) break;
        await this.tap({ t: 'move', dx: Math.sign(dx), dz: Math.sign(dz) });
        // R12 (#33): a espera do polegar pode durar ate 250 ms; uma magia (deficit do Zeno, cabo
        // do Jonas) pode teleportar a peca nela. Base do passo = a peca como estava no envio.
        const b = this.tv.active(s.index);
        if (b && b.id === active.id) this.onMove(s.index, b.id, b.pos.x, b.pos.z);
        await this.sleep(30); // espera a TV mostrar o passo
      }
      if (this.stop) return;
      if (misplay === 2) await this.sleep(800 + this.rng.int(1200)); // soltou tarde
      if (this.settle) await this.waitStill(s.index, active.id);
      const a = this.tv.active(s.index);
      if (a && a.id === active.id) await this.tap({ t: 'hard' });
    }
  }
}

const q = (xs: number[], p: number) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor(p * s.length))]!.toFixed(1); };

export async function runSim(o: SimOptions): Promise<SimResult> {
  const label = `${o.mode}/${o.difficulty}/ep${o.episode}/${o.seats}p/s${o.seed}${o.noCast ? '/nocast' : ''}`;
  const maxSeconds = o.maxSeconds ?? 240;
  const exceptions: string[] = [];
  const onExc = (e: unknown) => { exceptions.push(String((e as Error)?.stack ?? e).slice(0, 300)); };
  process.on('uncaughtException', onExc);
  process.on('unhandledRejection', onExc);
  let server: ChildProcess | undefined;
  const clients: Client[] = [];
  const people: Person[] = [];
  try {
    const srv = fork(fileURLToPath(new URL('./server-proc.ts', import.meta.url)), [JSON.stringify({ seed: o.seed, devGoalHeight: o.devGoalHeight })], { execArgv: ['--import', 'tsx'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    server = srv;
    const ask = <T>(pick: (m: Record<string, unknown>) => T | undefined, send?: string) => new Promise<T>((ok, ko) => {
      const on = (m: unknown) => { const v = pick(m as Record<string, unknown>); if (v !== undefined) { srv.off('message', on); ok(v); } };
      srv.on('message', on);
      srv.once('exit', (c) => ko(new Error(`servidor saiu ${c}`)));
      if (send) srv.send(send);
    });
    const port = await ask((m) => m.port as number | undefined);
    const errors: Record<string, number> = {};
    const tv = new Tv();
    const arena = new Client(port);
    clients.push(arena);
    await arena.open();
    arena.send({ t: 'create' });
    const code = (await arena.waitFor('room')).state.code;
    arena.send({ t: 'config', config: { mode: o.mode, difficulty: o.difficulty, episode: o.episode, theme: 'arcane', bots: 0, ...(o.series ? { series: true } : {}) } });

    const rng = new Rng(o.seed);
    // Personagens: 7 dos 24, girados pela seed, para a taxa de vitoria por personagem cobrir o elenco.
    const off = o.seed % ROSTER.length;
    const chars = Array.from({ length: o.seats }, (_, i) => ROSTER[(off + i * 5) % ROSTER.length]!.id);
    const skills = skillMix(o.seats);
    const goal = o.devGoalHeight ?? matchRules(o.mode, o.difficulty).goalHeight;
    const meter = new LatencyMeter(tv);
    const clock = new SimClock();
    for (let i = 0; i < o.seats; i++) {
      const c = new Client(port);
      clients.push(c);
      await c.open();
      c.send({ t: 'join', room: code, name: `sim ${i + 1}` });
      await c.waitFor('seat');
      c.send({ t: 'pick', character: chars[i] });
      c.send({ t: 'ready', on: true });
      await c.waitFor('room', (m) => m.state.seats.some((s) => s?.name === `sim ${i + 1}` && s.ready));
      const person = new Person(c, tv, new Rng(rng.int(2 ** 31)), PROFILES[skills[i]!], o.difficulty, goal, !!o.noCast,
        (seat, id, x0, z0) => meter.sent(seat, id, x0, z0, clock.now()), clock, o.mode === 'RACE', o.mode === 'RACE');
      c.onMsg = (m) => { if (m.t === 'error') errors[m.code] = (errors[m.code] ?? 0) + 1; if (m.t === 'self') person.onSelf(m.seat); };
      people.push(person);
    }

    const per = new Map<number, { cast: number; hit: number; alive: number; locked: number; elimAt: number | null }>();
    const seatOf = (i: number) => { let s = per.get(i); if (!s) { s = { cast: 0, hit: 0, alive: 0, locked: 0, elimAt: null }; per.set(i, s); } return s; };
    let results: Extract<ServerMsg, { t: 'results' }> | null = null;
    let seriesEpisodes = 0;
    let seriesDone = false;
    let seriesTick: number | null = null;
    let stepK = 0;
    let epStartK = 0;
    const epSeconds: number[] = [];
    let raceFinishTick: number | null = null;
    let snapshots = 0;
    let leader: number | null = null;
    let leadChanges = 0, comebacks = 0, leadChangingHits = 0;
    const lastAt = new Map<number, number>(); // vaga -> ultimo tick em que esteve em ultimo
    const hitsOnLeader: { tick: number; to: number }[] = [];
    const t0Tick = { v: -1 };
    const score = (s: MatchSnapshot['seats'][number]) => (o.mode === 'SURVIVAL' ? (s.lives ?? 0) * 1000 : 0) + s.height;
    arena.onMsg = (m) => {
      if (m.t === 'shapes') for (const sh of m.shapes as BodyShape[]) tv.shapes.set(sh.id, sh.cells);
      if (m.t === 'results') { results = m; seriesEpisodes++; epSeconds.push(+((stepK - epStartK) / HZ).toFixed(1)); }
      if (m.t === 'room' && m.state.series?.done) seriesDone = true;
      if (m.t === 'room' && m.state.phase === 'playing' && results !== null && o.series) {
        // Episodio seguinte da serie: a TV e as pessoas comecam do zero, como numa partida nova.
        tv.reset();
        epStartK = stepK;
        for (const p of people) { p.lastPiece = -1; p.self = null; }
        results = null;
      }
      if (m.t !== 'snapshot') return;
      const snap = m.snap;
      const prev = tv.snap;
      tv.update(snap);
      snapshots++;
      if (t0Tick.v < 0) t0Tick.v = snap.tick;
      meter.onSnapshot(clock.now());
      const span = prev ? snap.tick - prev.tick : 4;
      for (const e of snap.events) {
        if (e.type === 'cast') seatOf(e.from).cast++;
        if (e.type === 'hit') { seatOf(e.from).hit++; if (e.to !== undefined && e.to === leader) hitsOnLeader.push({ tick: e.tick, to: e.to }); }
      }
      const alive = snap.seats.filter((s) => !s.eliminated);
      for (const s of snap.seats) {
        const st = seatOf(s.index);
        if (s.eliminated) { st.elimAt ??= (snap.tick - t0Tick.v) / HZ; continue; }
        if (s.finished) { raceFinishTick ??= snap.tick; continue; }
        st.alive += span;
        const modal = s.effects.some((f) => f.id === 'status-modal');
        const cors = s.effects.some((f) => f.id === 'cors');
        st.locked += (s.lockedTicks > 0 || modal ? 1 : cors ? 0.5 : 0) * span;
      }
      // Lider com folga de 0,5 m, ignorando os 5 s iniciais (todo mundo a 0 m).
      if (alive.length >= 2 && snap.tick - t0Tick.v > 5 * HZ) {
        const ranked = [...alive].sort((a, b) => score(b) - score(a));
        const top = ranked[0]!;
        const last = ranked.at(-1)!;
        if (score(top) - score(last) > 0.5) lastAt.set(last.index, snap.tick);
        const curScore = leader === null ? -Infinity : score(snap.seats[leader]!);
        if (leader === null) leader = top.index;
        else if (top.index !== leader && score(top) > curScore + 0.5) {
          leadChanges++;
          const wasLast = lastAt.get(top.index);
          if (wasLast !== undefined && snap.tick - wasLast < 30 * HZ) comebacks++;
          const old = leader;
          if (hitsOnLeader.some((h) => h.to === old && snap.tick - h.tick <= 5 * HZ)) leadChangingHits++;
          leader = top.index;
        }
      }
    };

    // Passo travado: pessoas agem -> comandos saem em ordem de vaga -> servidor da 1 passo -> tudo que ele
    // mandou chega (ping/pong) antes do relogio andar. Cada socket so mexe no proprio estado (a TV so na arena),
    // entao a ordem de chegada entre sockets nao decide nada. Nenhum relogio de parede decide nada.
    for (const c of clients) c.lockstep = true;
    let stepped: (() => void) | null = null;
    srv.on('message', (m: { stepped?: boolean }) => { if (m?.stepped) stepped?.(); });
    const step = () => new Promise<void>((ok) => { stepped = ok; srv.send({ step: 1 }); });
    const sync = async () => { await Promise.all(clients.map((c) => c.ping())); };
    arena.send({ t: 'start' });
    await arena.flush();
    await sync();
    const plays = people.map((p) => p.play());
    const over = () => (o.series ? seriesDone : results !== null);
    for (let k = 1; k <= maxSeconds * HZ && !over(); k++) {
      await clock.advanceTo((k * 1000) / HZ);
      for (const c of clients) await c.flush();
      stepK = k;
      await step();
      await sync();
      if (o.series && seriesDone) seriesTick = k;
    }
    const st = await ask((m) => m.stats as { tickP99Ms: number; tickP50Ms: number; tickMaxMs: number; tickSamples: number } | undefined, 'stats');
    for (const p of people) p.stop = true;
    await clock.drain();
    await Promise.all(plays);

    const res = results as Extract<ServerMsg, { t: 'results' }> | null;
    const snap = tv.snap as MatchSnapshot | null;
    const seats: SimSeat[] = (snap?.seats ?? []).map((s, i) => {
      const x = seatOf(s.index);
      const row = res?.rows.find((r) => r.matchIndex === s.index);
      const person = people[i]!;
      return {
        matchIndex: s.index, character: s.character, skill: person.p.skill, spawned: s.piecesSpawned,
        lostBlocks: row?.lostBlocks ?? s.lostBlocks, bodiesSeen: tv.seenCount(s.index), height: +(row?.height ?? s.height).toFixed(2),
        finished: row?.finished ?? s.finished, eliminated: row?.eliminated ?? s.eliminated,
        eliminatedAtS: x.elimAt === null ? null : +x.elimAt.toFixed(1),
        casts: row?.magicCast ?? x.cast, hits: x.hit, lockedShare: x.alive ? +(x.locked / x.alive).toFixed(3) : 0,
        taps: person.taps, misplays: person.misplays, idles: person.idles, settles: person.settles, looks: person.looks,
      };
    });
    const winner = res?.winner ?? null;
    return {
      label, options: o, reachedResults: res !== null,
      ...(o.series ? { seriesSeconds: seriesTick === null ? null : +(seriesTick / HZ).toFixed(1), seriesEpisodes, seriesEpisodeSeconds: epSeconds } : {}),
      matchSeconds: snap && t0Tick.v >= 0 ? +((snap.tick - t0Tick.v) / HZ).toFixed(1) : 0,
      raceFinishS: raceFinishTick === null ? null : +((raceFinishTick - t0Tick.v) / HZ).toFixed(1),
      winner, winnerCharacter: winner === null ? null : (snap?.seats[winner]?.character ?? null),
      seats, leadChanges, comebacks, leadChangingHits,
      latencyMs: { n: meter.samples.length, expired: meter.expired, locked: meter.locked, p50: q(meter.samples, 0.5), p99: q(meter.samples, 0.99) },
      tickP99Ms: +st.tickP99Ms.toFixed(3), tick: { p50: +st.tickP50Ms.toFixed(3), max: +st.tickMaxMs.toFixed(1), samples: st.tickSamples }, errors, exceptions, snapshots,
    };
  } finally {
    for (const p of people) p.stop = true;
    for (const c of clients) c.close();
    if (server && server.exitCode === null) { const s = server; await new Promise((ok) => { s.once('exit', ok); s.send('close'); setTimeout(() => s.kill(), 3000); }); }
    process.off('uncaughtException', onExc);
    process.off('unhandledRejection', onExc);
  }
}
