import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { bestPlacement } from './bot.js';
import { MAX_SEATS, PHYSICS } from './constants.js';
import { PIECE_CELLS, PieceBag, STANDARD_KINDS, cellBoxes, cellsConnected, rotateCells, type Cell, type PieceKind } from './pieces.js';
import type { Command } from './protocol.js';
import { Rng } from './rng.js';
import { SUPREME, resolveModifiers, type CharacterId, type Modifiers } from './roster.js';
import {
  DIFFICULTIES, EPISODES, MAGIC, matchRules,
  type Difficulty, type DifficultyId, type Episode, type EpisodeId, type ModeId, type ModeRules, type ThemeId,
} from './rules.js';
import type { BodyShape, BodySnapshot, EffectFlag, EffectId, GameEvent, MatchSnapshot, PlacementHint, SeatSnapshot } from './view.js';
/** Vera (light): magias dark com prazo que ela arquiva na propria vaga (CORS e Status Report travam a magia: nunca chegam aqui). */
const FILED_FX: readonly EffectId[] = ['rotation-lock', 'fake-preview', 'low-contrast', 'context-switch'];

let ready: Promise<void> | null = null;
/** Carrega o WASM do Rapier (build deterministico) uma vez. */
export function initPhysics(): Promise<void> {
  ready ??= RAPIER.init();
  return ready;
}

export interface MatchConfig {
  seed: number;
  seats: readonly { character: CharacterId | null }[];
  mode: ModeId;
  difficulty: DifficultyId;
  episode: EpisodeId;
  theme: ThemeId;
}

interface ActivePiece {
  kind: PieceKind;
  cells: Cell[];
  body: RAPIER.RigidBody;
  colliders: RAPIER.Collider[];
  rotations: number;
  holdUsed: boolean;
  penalized: boolean;
  /** undefined = sem busca do Copiloto; null = buscou, mas a peca nao cabe. */
  placementHint?: PlacementHint | null;
  /** Hugo: ticks em que o hard drop desta peca espera a ADR. */
  hardLockTicks: number;
  /** Hugo: hard drop pedido durante a trava; solta quando ela acaba. */
  hardQueued: boolean;
  /** Mover/girar que chegou na espera de input: aplica no proximo tick livre, em ordem. */
  deferred: Command[];
  /** Ciro dark: pousa com atrito baixo. */
  jelly: boolean;
  /** Pedro light: cai mais devagar (prorrogacao). */
  slow: boolean;
}

type Vec = { x: number; y: number; z: number };
type Quat = { x: number; y: number; z: number; w: number };
interface Pose { body: RAPIER.RigidBody; pos: Vec; rot: Quat }

const qmul = (a: Quat, b: Quat): Quat => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
const qconj = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const qrot = (q: Quat, v: Vec): Vec => {
  const r = qmul(qmul(q, { ...v, w: 0 }), qconj(q));
  return { x: r.x, y: r.y, z: r.z };
};
const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 };
/** #82: centro de celula de 1 m apoiada no pedestal (y 0,5; girada ate ~0,87). */
const TOUCH_GROUND = 0.9;
/** #82: cubos de 1 m que se tocam: centros a 1 m (face) ate ~1,41 (aresta). Folga para o quique. */
const touching = (a: Vec, b: Vec): boolean => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 <= 1.5 * 1.5;
/** Quantos mover/girar barrados pela espera a peca guarda. Mais que isso cai fora (toque velho demais). */
const INPUT_QUEUE_CAP = 3;


export interface SeatState {
  readonly index: number;
  readonly character: CharacterId | null;
  readonly mods: Modifiers;
  readonly originX: number;
  readonly bag: PieceBag;
  queue: PieceKind[];
  holds: (PieceKind | null)[];
  active: ActivePiece | null;
  landed: RAPIER.RigidBody[];
  piecesSpawned: number;
  lostBlocks: number;
  lives: number;
  cooldown: number;
  lockedTicks: number;
  soft: boolean;
  hard: boolean;
  penaltyPiecesLeft: number;
  finishTicks: number;
  /** RACE: a torre ligada esta na meta; a peca ativa espera no alto (auditoria 2 F1). */
  atGoal: boolean;
  finished: boolean;
  eliminated: boolean;
  /** Saiu por AFK (forfeit): nunca vence pelo fim sem ninguem de pe (R36). */
  forfeited: boolean;
  /** Brisa: ticks restantes de amortecimento e de recarga. */
  tiltTicks: number;
  tiltCooldown: number;
  /** Ivo: ticks restantes de tremor. */
  tremorTicks: number;
  /** Magia (docs/0002 secao 3): carga guardada, pousos contados para a proxima, recarga em ticks. */
  charge: number;
  chargeProgress: number;
  magicCooldown: number;
  /** Efeitos com prazo, por id (ticks restantes). Vao para `effects` no snapshot. */
  fx: Map<EffectId, number>;
  /** Supremo que troca a proxima peca (Dorval, Hugo). */
  forcedNext: PieceKind | null;
  /** Ciro dark: a proxima peca nasce gelatina. */
  jellyNext: boolean;
  /** Ciro light: blocos perdidos que ainda nao contam. */
  gateLeft: number;
  /** Dimas: escudos contra magia dark. */
  shields: number;
  /** Tick da ultima magia dark recebida (Brisa). */
  lastDark: number | null;
  /** Otto light: viga fixa temporaria. */
  bridge: RAPIER.RigidBody | null;
  /** Zeno light: ultima posicao livre da peca durante o z-index. */
  phaseClear: Vec | null;
  /** Bento: poses dos corpos pousados nos ultimos 3 s (1 entrada por tick). */
  history: Pose[][];
  /** Placar: supremos lancados e magias dark recebidas (sem as anuladas). */
  casts: number;
  hitsTaken: number;
  /** Pousos da vaga (Jonas: abracadeira e alerta de manutencao contam por aqui; a arena conta os eventos `land`). */
  lands: number;
  /** Jonas: blocos com abracadeira -> ticks restantes (cada um com o proprio prazo); organizacao (light) na torre inteira. */
  tied: Map<RAPIER.RigidBody, number>;
  organizeTicks: number;
  /** Jonas: amortecimento ligado no tick anterior (para desligar 1 vez no fim). */
  steadyOn: boolean;
  /** Ari light: pecas que ainda vao sozinhas ao melhor encaixe. */
  autopilotLeft: number;
  /** Pedro light: pecas que ainda nascem com a queda lenta (prorrogacao). */
  slowLeft: number;
  /** Pedro dark: ticks restantes de queda rapida (juros de mora). */
  fastTicks: number;
  /** Olga light: a proxima magia dark recebida volta para quem lancou (reconvencao). */
  retort: boolean;
  /** Olga dark: ticks restantes de espera em dobro para mover e girar (prazo em dobro). */
  slowInputTicks: number;
  /** Mara light: a proxima peca e a padrao que melhor encaixa na torre (recrutamento). */
  recruitNext: boolean;
  /** Mara dark: ticks restantes da rajada de vento na torre (clima tenso). */
  gustTicks: number;
}

export interface BodyView {
  cells: readonly Cell[];
  pos: { x: number; y: number; z: number };
  rot: { x: number; y: number; z: number; w: number };
  kind: PieceKind;
}

export class Match {
  readonly world: RAPIER.World;
  readonly seats: SeatState[];
  readonly difficulty: Difficulty;
  readonly episode: Episode;
  readonly mode: ModeRules;
  tick = 0;
  winner: number | null = null;
  /** SURVIVAL com 6 ou 7 vagas: sobraram 2 torres (ver startDuel). */
  private duel = false;
  /** SURVIVAL/PUZZLE: vagas de pe no ultimo checkSurvival (null = todas). */
  private standing: SeatState[] | null = null;
  private readonly pending: Command[][];
  /** Por handle do Rapier. Apagado no remove: o Rapier reusa handles. */
  private readonly meta = new Map<number, BodyShape>();
  private nextBodyId = 1;
  private shapeEvents: BodyShape[] = [];
  private readonly cellShape: RAPIER.Cuboid;
  /** Ciro: ticks restantes da marca de stress, por id de corpo. */
  private readonly stress = new Map<number, number>();
  /** Eventos desde o ultimo snapshot() (review r3 #3). */
  private events: GameEvent[] = [];
  /** Ids de corpo teleportados desde o ultimo snapshot() (review r3 #7). */
  private snapped = new Set<number>();

  constructor(readonly config: MatchConfig) {
    if (config.seats.length < 1 || config.seats.length > MAX_SEATS) {
      throw new Error(`vagas devem ser 1..${MAX_SEATS}`);
    }
    this.difficulty = DIFFICULTIES[config.difficulty];
    this.episode = EPISODES[config.episode];
    this.mode = matchRules(config.mode, config.difficulty, config.seats.length);
    this.world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 });
    this.world.timestep = PHYSICS.dt;
    // 3D: 2 iteracoes do solver em vez de 4 (padrao do Rapier). Medido no STAFF com 7 torres de
    // pe: o p50 do tick cai ~25% e a perda de blocos do bot de encaixe nao sobe (race.test).
    // 2,5D segue com 4: ja e barato (p99 0,8-1,9 ms) e nao foi medido com 2.
    if (!this.difficulty.lockZ) this.world.integrationParameters.numSolverIterations = PHYSICS.solverIterations3D;
    const q = PHYSICS.queryHalfExtent;
    const side = PHYSICS.querySideHalfExtent;
    this.cellShape = new RAPIER.Cuboid(side, q, side);
    this.pending = config.seats.map(() => []);
    this.seats = config.seats.map((s, i) => this.createSeat(i, s.character));
    for (const seat of this.seats) this.spawn(seat);
  }

  private createSeat(index: number, character: CharacterId | null): SeatState {
    const originX = index * PHYSICS.seatSpacing;
    const hd = this.difficulty.lockZ ? PHYSICS.pedestalHalfDepth25D : PHYSICS.pedestalHalfDepth3D;
    const ped = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(originX, -0.5, 0));
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(PHYSICS.pedestalHalfWidth, 0.5, hd).setFriction(PHYSICS.baseFriction),
      ped,
    );
    const raceMods = character && this.config.mode === 'RACE' ? this.difficulty.raceCharacterMods?.[character] : undefined;
    const survival6p = character && this.config.mode === 'SURVIVAL' && this.config.seats.length === 6
      ? this.difficulty.survivalCharacterMods6p?.[character] : undefined;
    const mods = { ...resolveModifiers(character), ...raceMods, ...survival6p };
    // Mesma seed para todas as vagas: todos recebem a mesma sequencia de pecas.
    const bag = new PieceBag(new Rng(this.config.seed));
    const seat: SeatState = {
      index, character, mods, originX, bag,
      queue: [], holds: Array.from({ length: mods.holdSlots }, () => null),
      active: null, landed: [],
      piecesSpawned: 0, lostBlocks: 0,
      lives: this.mode.lives, cooldown: 0, lockedTicks: 0,
      soft: false, hard: false, penaltyPiecesLeft: 0,
      finishTicks: 0, atGoal: false, finished: false, eliminated: false, forfeited: false,
      tiltTicks: 0, tiltCooldown: 0, tremorTicks: 0,
      charge: this.mode.startCharges, chargeProgress: 0, magicCooldown: 0, fx: new Map(),
      forcedNext: null, jellyNext: false, gateLeft: 0, shields: mods.shields, lastDark: null,
      bridge: null, phaseClear: null, history: [], casts: 0, hitsTaken: 0,
      lands: 0, tied: new Map(), organizeTicks: 0, steadyOn: false, autopilotLeft: 0, slowLeft: 0, fastTicks: 0, retort: false, slowInputTicks: 0,
      recruitNext: false, gustTicks: 0,
    };
    if (mods.startHold && seat.holds.length > 0) seat.holds[0] = mods.startHold;
    for (let i = 0; i < mods.previewCount; i++) seat.queue.push(bag.next());
    return seat;
  }

  /**
   * Altura do topo da torre (m acima do pedestal). Aproximacao: centro do cubo + 0.5.
   * #82: so conta corpo ligado ao pedestal (ou a viga do Otto) por uma cadeia de celulas que
   * se tocam. Um bloco arremessado no ar seguia em `landed` e contava (seed 6: 42 m com 20 celulas).
   * Geometria, nao contato do Rapier: a peca que acabou de pousar ainda nao passou por um step
   * e o spawn logo depois do pouso tem de ve-la.
   */
  towerHeight(seat: SeatState): number {
    return this.towerScan(seat).h;
  }

  private towerScan(seat: SeatState): { h: number; on: boolean[] } {
    const bodies = seat.landed.map((b) => this.cellCenters(b));
    const roots = seat.bridge ? this.cellCenters(seat.bridge) : [];
    const touches = (a: Vec[], b: Vec[]) => a.some((c) => b.some((o) => touching(c, o)));
    const on = bodies.map((cells) =>
      cells.some((c) => c.y <= TOUCH_GROUND && Math.abs(c.x - seat.originX) <= PHYSICS.pedestalHalfWidth + 0.5) ||
      touches(cells, roots),
    );
    // Busca em largura: cada corpo apoiado entra 1 vez na fila e testa so os que faltam.
    const queue = on.flatMap((v, i) => (v ? [i] : []));
    let h = 0;
    for (let k = 0; k < queue.length; k++) {
      const cells = bodies[queue[k]!]!;
      for (const c of cells) h = Math.max(h, c.y + 0.5);
      for (let j = 0; j < bodies.length; j++) {
        if (!on[j] && touches(cells, bodies[j]!)) {
          on[j] = true;
          queue.push(j);
        }
      }
    }
    return { h, on };
  }

  /** Topo de todo corpo pousado da vaga, apoiado ou no ar: a peca nova nasce acima de tudo. */
  private topOfLanded(seat: SeatState): number {
    let h = 0;
    for (const b of seat.landed) {
      for (const c of this.cellCenters(b)) h = Math.max(h, c.y + 0.5);
    }
    return h;
  }

  /**
   * Centro de cada celula do corpo, no mundo. Os colisores sao caixas juntadas (cellBoxes),
   * entao a celula nao e mais um colisor: sai da forma registrada e da pose do corpo.
   */
  cellCenters(b: RAPIER.RigidBody): Vec[] {
    const t = b.translation();
    const r = b.rotation();
    return this.shapeOf(b).cells.map(([x, y, z]) => {
      const p = qrot(r, { x, y, z });
      return { x: t.x + p.x, y: t.y + p.y, z: t.z + p.z };
    });
  }

  /**
   * Inclinacao da torre em graus (docs/0002): media, ponderada pela massa, do angulo entre o
   * eixo y local de cada corpo pousado e a vertical. 0 sem corpos.
   */
  towerTilt(seat: SeatState): number {
    let sum = 0;
    let mass = 0;
    for (const b of seat.landed) {
      const r = b.rotation();
      const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
      const m = b.mass();
      sum += m * Math.acos(Math.min(1, Math.max(-1, upY)));
      mass += m;
    }
    return mass > 0 ? (sum / mass) * (180 / Math.PI) : 0;
  }

  private lowMassLimit(seat: SeatState): number {
    if (seat.mods.lowMassBelowY !== -1) return seat.mods.lowMassBelowY;
    return Number.isFinite(this.mode.goalHeight) ? this.mode.goalHeight / 2 : 6;
  }

  private nextKind(seat: SeatState): PieceKind {
    if (seat.forcedNext) {
      const k = seat.forcedNext;
      seat.forcedNext = null;
      return k;
    }
    if (seat.recruitNext) {
      seat.recruitNext = false;
      return this.recruit(seat);
    }
    const every = seat.mods.megaPieceEvery;
    if (every > 0 && (seat.piecesSpawned + 1) % every === 0) return 'MEGA6';
    seat.queue.push(seat.bag.next());
    return seat.queue.shift()!;
  }

  /** Mara (Recrutamento): a peca padrao que melhor encaixa na torre agora (menor nota do bot de encaixe). Nao gasta a fila. */
  private recruit(seat: SeatState): PieceKind {
    let best = STANDARD_KINDS[0]!;
    let score = Infinity;
    for (const k of STANDARD_KINDS) {
      const plan = bestPlacement(this, seat, PIECE_CELLS[k]);
      if (plan && plan.score < score - 1e-9) {
        best = k;
        score = plan.score;
      }
    }
    return best;
  }

  private copilotActive(seat: SeatState): boolean {
    return seat.character === 'tavio' && !seat.finished && !seat.eliminated && this.winner === null;
  }

  /** Tavio (Copiloto Heuristico): a sombra do melhor encaixe da peca da vez. Na chegada (nascimento, Hold) e quando a forma muda (Venda Casada do Raul). */
  private copilot(seat: SeatState): void {
    const p = seat.active;
    if (!p || !this.copilotActive(seat)) return;
    const plan = bestPlacement(this, seat);
    p.placementHint = plan && { x: plan.x, y: plan.y, z: plan.z, cells: plan.cells };
  }

  private spawn(seat: SeatState, forced?: PieceKind): void {
    const kind = forced ?? this.nextKind(seat);
    seat.piecesSpawned++;
    seat.hard = false; // CA-07: o hard drop e da peca que caiu; a nova (pouso, abismo, hold) nasce na queda normal
    // #82: nascer acima so da torre punha a peca dentro de um bloco arremessado ainda no ar; o
    // pouso sobreposto lancava a pilha (medido: 57 corpos a 70 m, 27 m/s, na vaga do Dimas).
    const y = this.topOfLanded(seat) + PHYSICS.spawnClearance - seat.mods.spawnLowerMeters;
    // Raul (Prospeccao Ativa): nasce `spawnOffset` m fora do centro, um lado a cada peca.
    const at = { x: seat.originX + seat.mods.spawnOffset * (seat.piecesSpawned % 2 === 0 ? 1 : -1), y, z: 0 };
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z));
    let cells = [...PIECE_CELLS[kind]];
    // Mara (Dinamica de Grupo): a peca n nasce girada n * spawnSpin quartos de volta (z), se couber.
    const spin = (seat.mods.spawnSpin * seat.piecesSpawned) % 4;
    if (spin > 0) {
      let turned = cells;
      for (let i = 0; i < spin; i++) turned = rotateCells(turned, 'z', 1);
      if (this.inLane(seat, turned, at) && this.canPlace(turned, at, body)) cells = turned;
    }
    const penalized = seat.penaltyPiecesLeft > 0;
    if (penalized) seat.penaltyPiecesLeft--;
    const lock = seat.mods.hardDropLock;
    const hardLockTicks = lock && seat.piecesSpawned % lock.every === 0 ? Math.round(lock.seconds * PHYSICS.tickHz) : 0;
    seat.active = { kind, cells, body, colliders: [], rotations: 0, holdUsed: false, penalized, hardLockTicks, hardQueued: false, deferred: [], jelly: seat.jellyNext, slow: seat.slowLeft > 0 };
    seat.jellyNext = false;
    if (seat.slowLeft > 0) seat.slowLeft--;
    if (seat.mods.spawnLockSeconds > 0) seat.lockedTicks = Math.max(seat.lockedTicks, this.ticks(seat.mods.spawnLockSeconds));
    this.buildColliders(seat.active);
    if (seat.mods.autoOrient) this.autoOrient(seat);
    if (seat.autopilotLeft > 0) this.autopilot(seat);
    this.copilot(seat);
    // Zeno light: a peca em queda ja e sensor (buildColliders); so o ponto de volta muda.
    if (seat.fx.has('z-index')) seat.phaseClear = at;
  }

  private buildColliders(p: ActivePiece): void {
    for (const c of p.colliders) this.world.removeCollider(c, false);
    p.colliders = cellBoxes(p.cells).map(({ center: [x, y, z], half: [hx, hy, hz] }) =>
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(x, y, z)
          .setFriction(PHYSICS.baseFriction)
          .setDensity(PHYSICS.baseDensity)
          // A peca em queda e um cursor cinematico: a colisao dela e o canPlace. Solida, ela passa
          // a ate 30 m/s rente aos blocos e o contato do Rapier arremessa a torre (medido: 14 m/s
          // em blocos parados sem nenhuma sobreposicao). Vira solida no land().
          .setSensor(true),
        p.body,
      ),
    );
    // Id proprio e crescente: um handle reusado nunca herda a forma de um corpo velho.
    const id = this.meta.get(p.body.handle)?.id ?? this.nextBodyId++;
    const shape: BodyShape = { id, kind: p.kind, cells: p.cells };
    this.meta.set(p.body.handle, shape);
    this.shapeEvents.push(shape);
    // #161: a vaga do alvo pode ja ter marcado a queda deste tick (step) antes da magia de outra vaga mudar a forma.
    // A forma nova tem de caber no destino; senao a peca fica onde esta neste tick (o world.step a enfiaria no apoio).
    const at = p.body.translation();
    const next = p.body.nextTranslation();
    if ((next.x !== at.x || next.y !== at.y || next.z !== at.z) && !this.canPlace(p.cells, next, p.body)) {
      p.body.setNextKinematicTranslation(at);
    }
  }

  private removeBody(b: RAPIER.RigidBody): void {
    this.meta.delete(b.handle);
    this.world.removeRigidBody(b);
  }

  private shapeOf(b: RAPIER.RigidBody): BodyShape {
    const m = this.meta.get(b.handle);
    if (!m) throw new Error(`corpo sem forma registrada: handle ${b.handle}`);
    return m;
  }

  private canPlace(cells: readonly Cell[], pos: { x: number; y: number; z: number }, self: RAPIER.RigidBody): boolean {
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    for (const [cx, cy, cz] of cells) {
      let hit = false;
      this.world.intersectionsWithShape(
        { x: pos.x + cx, y: pos.y + cy, z: pos.z + cz }, rot, this.cellShape,
        () => { hit = true; return false; },
        undefined, undefined, undefined, self,
      );
      if (hit) return false;
    }
    return true;
  }

  fallSpeed(seat: SeatState): number {
    if (seat.hard) return PHYSICS.hardDropSpeed * seat.mods.hardDropMul;
    const d = this.difficulty;
    let v = PHYSICS.baseFallSpeed * (this.config.mode === 'RACE' ? d.raceFallSpeedMul ?? d.fallSpeedMul : d.fallSpeedMul) * seat.mods.fallSpeedMul;
    if (this.duel) v *= this.difficulty.survivalDuel7p?.fallSpeedMul ?? 1;
    if (seat.active?.penalized) v *= seat.mods.lostBlockPenaltyFallMul;
    if (seat.active?.slow) v *= SUPREME.pedro.slowMul;
    if (seat.fastTicks > 0) v *= SUPREME.pedro.fastMul;
    if (seat.soft) v *= PHYSICS.softDropMultiplier * seat.mods.softDropMul;
    return v;
  }

  push(seatIndex: number, cmd: Command): void {
    const q = this.pending[seatIndex];
    if (!q) throw new Error(`vaga invalida: ${seatIndex}`);
    q.push(cmd);
  }

  private apply(seat: SeatState, cmd: Command): void {
    // Soltar nao e uma acao de jogo: mesmo travada, a vaga nao deve reter o input antigo.
    if (cmd.t === 'soft' && !cmd.on) { seat.soft = false; return; }
    const p = seat.active;
    if (!p || seat.lockedTicks > 0 || seat.fx.has('status-modal')) return;
    // CORS (Otto dark): metade dos ticks sem input e nenhuma magia.
    if (seat.fx.has('cors') && (cmd.t === 'magic' || this.tick % 2 === 0)) return;
    switch (cmd.t) {
      case 'magic': return this.magic(seat, cmd.side, cmd.target);
      case 'soft': seat.soft = cmd.on; return;
      case 'hard': return this.hardDrop(seat, p);
      case 'hold': return this.hold(seat, cmd.slot);
      case 'move': {
        if (seat.cooldown > 0) return this.defer(p, cmd);
        const dz = this.difficulty.lockZ ? 0 : cmd.dz;
        const dx = seat.fx.has('context-switch') ? -cmd.dx : cmd.dx;
        const t = p.body.translation();
        const next = { x: t.x + dx * PHYSICS.gridStep, y: t.y, z: t.z + dz * PHYSICS.gridStep };
        // N1 (auditoria chat-90): a borda da faixa e parede, tambem para o z-index do Zeno.
        if (!this.inLane(seat, p.cells, next)) { seat.cooldown = this.cooldownTicks(seat); return; }
        const free = this.canPlace(p.cells, next, p.body);
        if (free || seat.fx.has('z-index')) p.body.setTranslation(next, true);
        if (free && seat.fx.has('z-index')) seat.phaseClear = next;
        seat.cooldown = this.cooldownTicks(seat);
        return;
      }
      case 'rotate': {
        if (!this.difficulty.rotationAxes.includes(cmd.axis) || seat.fx.has('rotation-lock')) return;
        if (seat.cooldown > 0) return this.defer(p, cmd);
        p.rotations++;
        const limit = seat.mods.rotationRateLimit;
        if (limit > 0 && p.rotations > limit) {
          seat.lockedTicks = Math.round(seat.mods.rateLimitLockSeconds * PHYSICS.tickHz);
          return;
        }
        const cells = rotateCells(p.cells, cmd.axis, cmd.dir);
        if (this.inLane(seat, cells, p.body.translation()) && this.canPlace(cells, p.body.translation(), p.body)) {
          p.cells = cells;
          this.buildColliders(p);
        }
        seat.cooldown = this.cooldownTicks(seat, true);
        return;
      }
    }
  }

  /** Hard drop pedido (comando ou Piloto Automatico do Ari). Com a assinatura pendente (Falta Assinatura, revisao de ADR), fica pedido ate ela sair. */
  private hardDrop(seat: SeatState, p: ActivePiece): void {
    if (p.hardLockTicks === 0) seat.hard = true;
    else p.hardQueued = true;
  }

  /**
   * Toda celula dentro da faixa da vaga (meio caminho ate o pedestal vizinho). N1: sem isso a peca
   * ativa andava ate x=12, na faixa do vizinho, e mudava a torre dele.
   */
  private inLane(seat: SeatState, cells: readonly Cell[], pos: { x: number }): boolean {
    return cells.every(([cx]) => Math.abs(pos.x + cx - seat.originX) + 0.5 <= PHYSICS.seatSpacing / 2);
  }

  /** Toque na espera nao some (auditoria r5 A1-A3): fica na fila da peca ate o proximo tick livre. */
  private defer(p: ActivePiece, cmd: Command): void {
    if (p.deferred.length < INPUT_QUEUE_CAP) p.deferred.push(cmd);
  }

  /**
   * Ticks de espera entre mover/girar para a vaga, ja com os efeitos do elenco. `rotate`: espera de girar (Rita); senao, de
   * mover (Gilda). O prazo em dobro (Olga dark) vale para os dois.
   */
  cooldownTicks(seat: SeatState, rotate = false): number {
    let mul = seat.mods.inputCooldownMul;
    mul *= rotate ? seat.mods.rotateCooldownMul : seat.mods.moveCooldownMul;
    if (seat.slowInputTicks > 0) mul *= SUPREME.olga.slowInputMul;
    if (seat.mods.highCooldownMul !== 1 && this.towerHeight(seat) >= this.lowMassLimit(seat)) mul *= seat.mods.highCooldownMul;
    return Math.max(1, Math.round(PHYSICS.inputCooldownTicks * mul));
  }

  private hold(seat: SeatState, slot: number): void {
    const p = seat.active;
    if (!p || p.holdUsed || slot >= seat.holds.length) return;
    const stored = seat.holds[slot] ?? null;
    seat.holds[slot] = p.kind;
    if (p.jelly) seat.jellyNext = true; // a gelatina do Ciro segue para a peca que entra
    if (p.slow) seat.slowLeft++; // a prorrogacao do Pedro segue para a peca que entra
    this.removeBody(p.body);
    seat.piecesSpawned--; // a troca nao conta como peca nova
    this.spawn(seat, stored ?? undefined);
    if (seat.active) seat.active.holdUsed = true;
  }

  private land(seat: SeatState, p: ActivePiece): void {
    // Sem isto o corpo herda a velocidade de queda (ate 30 m/s no hard drop) e quica para o abismo.
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const c of p.colliders) c.setSensor(false);
    if (this.difficulty.lockZ) {
      // Trava z e o giro em y, mas NAO o giro em x. Com os 3 travados (corpo 2D puro) o Rapier
      // zera o atrito: medido, um bloco a 1 m/s no pedestal desliza sem frear e a torre escorrega
      // para o abismo. Qualquer 2 dos 3 mantem o atrito. Sem forca em z, o giro em x fica pequeno
      // e o peso o desfaz (medido: < 0,5 grau nos blocos sobre o pedestal, 7 vagas com vento).
      // shortcut: o giro em x fica livre; trocar por trava total se o Rapier corrigir o atrito.
      p.body.setEnabledTranslations(true, true, false, true);
      p.body.setEnabledRotations(true, false, true, true);
    }
    const low = p.body.translation().y < this.lowMassLimit(seat);
    const density = PHYSICS.baseDensity * (low ? seat.mods.lowMassMul : 1);
    const snap = seat.mods.gridSnap;
    let frictionMul = this.episode.frictionMul * seat.mods.landFrictionMul;
    if (snap) {
      if (this.alignedToSupport(p, snap.tolerance)) frictionMul *= snap.frictionMul;
      else seat.tremorTicks = Math.round(snap.tremorSeconds * PHYSICS.tickHz);
    }
    const friction = p.jelly ? SUPREME.ciro.jellyFriction : PHYSICS.baseFriction * frictionMul;
    for (const c of p.colliders) {
      c.setDensity(density);
      c.setFriction(friction);
    }
    // Vento: forca constante, gravada 1 vez (o Rapier guarda a forca entre os steps). Reaplicar a
    // cada tick com wakeUp acordava todo corpo pousado e nenhum dormia (medido: 330 de 330
    // acordados, STAFF 7 vagas). Corpo dormindo nao sente o vento ate um contato o acordar
    // (medido: um corpo que cai numa pilha dormindo acorda a pilha inteira).
    const wind = this.windForce(seat, p.cells.length);
    if (wind !== 0) p.body.addForce({ x: wind, y: 0, z: 0 }, true);
    seat.landed.push(p.body);
    const landed: GameEvent = { tick: this.tick, type: 'land', from: seat.index };
    if (seat.hard) landed.hard = true; // tremor do hard drop e texto da Yara na arena: a velocidade nao separa o soft rapido
    this.events.push(landed);
    seat.lands++;
    const tie = seat.mods.cableTie;
    if (tie && seat.lands % tie.every === 0) seat.tied.set(p.body, this.ticks(tie.seconds));
    const desk = seat.mods.maintAlert;
    if (desk && seat.lands % desk.every === 0) seat.lockedTicks = Math.max(seat.lockedTicks, this.ticks(desk.seconds));
    const prov = seat.mods.shieldEvery;
    if (prov && seat.lands % prov.every === 0 && seat.shields < prov.max) seat.shields++;
    this.addCharge(seat, this.mode.chargePerLand * seat.mods.chargeMul);
    seat.active = null;
    this.spawn(seat);
  }

  /** Forca constante (N) num corpo pousado de `cells` celulas: vento do episodio mais a rajada da Mara, vezes a Pesquisa de Clima. */
  private windForce(seat: SeatState, cells: number): number {
    const gust = seat.gustTicks > 0 ? SUPREME.mara.gustForce : 0;
    return (this.episode.windForcePerCell * this.difficulty.windMul + gust) * seat.mods.windMul * cells;
  }

  /** Mara: regrava a forca constante nos corpos pousados da vaga quando a rajada comeca ou acaba. */
  private blow(seat: SeatState): void {
    for (const b of seat.landed) {
      b.resetForces(true);
      const f = this.windForce(seat, this.shapeOf(b).cells.length);
      if (f !== 0) b.addForce({ x: f, y: 0, z: 0 }, true);
    }
  }

  /** Soma progresso a carga da magia (pouso; estorno do Felix). Na recarga ou com a carga cheia, nao conta. */
  private addCharge(seat: SeatState, amount: number): void {
    if (seat.magicCooldown > 0 || seat.charge >= MAGIC.maxCharges) return;
    // 1e-9: no 3D o pouso do Pedro vale 0,8, e 10 pousos somam 7,999999999999999 (pediam um 11o).
    if ((seat.chargeProgress += amount) < MAGIC.piecesPerCharge - 1e-9) return;
    seat.charge++;
    seat.chargeProgress = 0;
    this.events.push({ tick: this.tick, type: 'charge', from: seat.index });
  }

  /**
   * Ivo (docs/0002): a peca pousa alinhada quando o deslocamento x/z ate o corpo que a apoia
   * (pedestal ou bloco) fica a `tol` de um multiplo de 0,5 m. Apoio = 1o colisor logo abaixo de
   * uma celula, na ordem das celulas.
   * shortcut: ignora o giro do apoio; trocar por pose relativa completa se apoio girado contar.
   */
  private alignedToSupport(p: ActivePiece, tol: number): boolean {
    const support = this.supportOf(p.body, p.cells);
    if (!support) return true;
    const t = p.body.translation();
    const s = support.translation();
    const off = (d: number) => Math.abs(d - Math.round(d / PHYSICS.gridStep) * PHYSICS.gridStep);
    return off(t.x - s.x) <= tol && off(t.z - s.z) <= tol;
  }

  /** 1o corpo logo abaixo de uma celula (na ordem das celulas). Ignora o giro de `body`. */
  private supportOf(body: RAPIER.RigidBody, cells: readonly Cell[]): RAPIER.RigidBody | null {
    const t = body.translation();
    let support: RAPIER.RigidBody | null = null;
    for (const [cx, cy, cz] of cells) {
      this.world.intersectionsWithShape(
        { x: t.x + cx, y: t.y + cy - 0.5, z: t.z + cz }, IDENTITY, this.cellShape,
        (c) => { support = c.parent(); return support === null; },
        undefined, undefined, undefined, body,
      );
      if (support) break;
    }
    return support;
  }

  /** Brisa: liga/mantem/desliga o amortecimento da torre. */
  private tiltGuard(seat: SeatState): void {
    const g = seat.mods.tiltGuard;
    if (!g) return;
    if (seat.tiltCooldown > 0) seat.tiltCooldown--;
    if (seat.tiltTicks === 0 && seat.tiltCooldown === 0 && this.towerTilt(seat) > g.maxTiltDeg) {
      seat.tiltTicks = Math.round(g.seconds * PHYSICS.tickHz);
      seat.tiltCooldown = Math.round(g.cooldownSeconds * PHYSICS.tickHz);
    }
    if (seat.tiltTicks === 0) return;
    seat.tiltTicks--;
    const on = seat.tiltTicks > 0;
    for (const b of seat.landed) {
      b.setLinearDamping(on ? g.linearDamping : 0);
      b.setAngularDamping(on ? g.angularDamping : 0);
    }
  }

  /** Ivo: pulsos laterais de sinal alternado na torre inteira. */
  private tremor(seat: SeatState): void {
    const g = seat.mods.gridSnap;
    if (!g || seat.tremorTicks === 0) return;
    if (seat.tremorTicks % g.tremorPeriodTicks === 0) {
      const sign = (seat.tremorTicks / g.tremorPeriodTicks) % 2 === 0 ? 1 : -1;
      for (const b of seat.landed) b.applyImpulse({ x: sign * g.tremorImpulse * b.mass(), y: 0, z: 0 }, true);
    }
    seat.tremorTicks--;
  }

  /**
   * Jonas: abracadeira (1 bloco) e organizacao (torre inteira) amortecem com os numeros da abracadeira. Ao acabar os dois,
   * desliga 1 vez. Nao mexe em torre sem Jonas (o amortecimento da Brisa e de outra vaga).
   */
  private steady(seat: SeatState): void {
    const g = seat.mods.cableTie;
    if (!g) return;
    // Um prazo de N ticks segura exatamente N world.step: conta este passo e so depois desconta.
    const tiedNow = new Set<RAPIER.RigidBody>();
    for (const [b, left] of seat.tied) {
      if (!seat.landed.includes(b)) { seat.tied.delete(b); continue; }
      tiedNow.add(b);
      if (left > 1) seat.tied.set(b, left - 1);
      else seat.tied.delete(b);
    }
    const organizing = seat.organizeTicks > 0;
    if (organizing) seat.organizeTicks--;
    const on = tiedNow.size > 0 || organizing;
    if (!on && !seat.steadyOn) return;
    for (const b of seat.landed) {
      const held = organizing || tiedNow.has(b);
      b.setLinearDamping(held ? g.linearDamping : 0);
      b.setAngularDamping(held ? g.angularDamping : 0);
    }
    seat.steadyOn = on;
  }

  /** Ciro: renova a marca de corpos girando acima do limiar; as outras contam para baixo. */
  private trackStress(): void {
    const g = this.seats.find((s) => s.mods.stressVision)?.mods.stressVision;
    if (!g) return;
    const hold = Math.round(g.holdSeconds * PHYSICS.tickHz);
    for (const [id, left] of this.stress) {
      if (left <= 1) this.stress.delete(id);
      else this.stress.set(id, left - 1);
    }
    for (const seat of this.seats) {
      for (const b of seat.landed) {
        const w = b.angvel();
        if (Math.hypot(w.x, w.y, w.z) > g.angularSpeed) this.stress.set(this.shapeOf(b).id, hold);
      }
    }
  }

  private ticks(seconds: number): number {
    return Math.round(seconds * PHYSICS.tickHz);
  }

  /** Prazo de magia dark recebida pela vaga `t`, em ticks (Olga: o Recurso encurta). */
  private darkTicks(t: SeatState, seconds: number): number {
    return this.ticks(seconds * t.mods.darkDurationMul);
  }

  /** Conta os efeitos com prazo para baixo; ao vencer, desfaz o que precisa. */
  private tickFx(seat: SeatState): void {
    for (const [id, left] of seat.fx) {
      if (left > 1) {
        seat.fx.set(id, left - 1);
        continue;
      }
      seat.fx.delete(id);
      if (id === 'bridge' && seat.bridge) {
        this.removeBody(seat.bridge);
        seat.bridge = null;
      }
      const p = seat.active;
      if (id === 'z-index' && p && seat.phaseClear && !this.canPlace(p.cells, p.body.translation(), p.body)) {
        // Terminou dentro de outro bloco: volta para a ultima posicao livre.
        p.body.setTranslation(seat.phaseClear, true);
        this.teleported(p.body);
      }
      if (id === 'z-index') seat.phaseClear = null;
    }
  }

  /**
   * Supremo (docs/0002 secoes 3 e 4). Sem carga, alvo invalido ou metade inexistente:
   * comando descartado e carga mantida (review #14).
   */
  private magic(seat: SeatState, side: 'light' | 'dark', target: number | undefined): void {
    const id = seat.character;
    if (!id || seat.charge < 1) return;
    const ev = { tick: this.tick, from: seat.index, side, character: id };
    let progress = 0; // Raul (Comissao): o acerto dark no rival ja adianta pousos da proxima carga
    if (side === 'light') {
      if (id === 'dorval') return; // so tem a metade dark
      const cast: GameEvent = { ...ev, type: 'cast' };
      this.events.push(cast);
      if (this.light(seat, id) === false) cast.noEffect = true;
    } else {
      if (target === undefined || !this.targetsOf(seat.index).includes(target)) return;
      const aimed = this.seats[target]!;
      this.events.push({ ...ev, type: 'cast', to: target });
      // Olga (Reconvencao): a magia volta para quem lancou; o escudo dele ainda anula.
      const t = aimed.retort ? seat : aimed;
      aimed.retort = false;
      if (t.shields > 0) {
        t.shields--; // Dimas: anula sem contar como magia recebida
        this.events.push({ ...ev, type: 'blocked', to: t.index });
      } else {
        const hit: GameEvent = { ...ev, type: 'hit', to: t.index };
        if (this.dark(t, id, seat.mods) === false) hit.noEffect = true;
        this.darkReceived(t);
        t.hitsTaken++;
        this.events.push(hit);
        if (t !== seat) progress = this.mode.chargePerLand * seat.mods.hitCommission;
      }
    }
    seat.charge = Math.max(0, seat.charge - 1); // o corte de verba do Felix devolvido ja tirou esta carga
    seat.casts++;
    seat.chargeProgress = progress;
    seat.magicCooldown = this.ticks(this.mode.magicCooldownSeconds * seat.mods.magicCooldownMul);
  }

  /** Metade light. false = lancada sem efeito (nada a mudar): o evento leva `noEffect` e a arena mostra "sem efeito". */
  private light(seat: SeatState, id: Exclude<CharacterId, 'dorval'>): boolean | void {
    switch (id) {
      case 'brisa':
        if (seat.landed.length < 2) return false; // a solda pede 2 blocos pousados
        return this.weld(seat.landed.slice(-SUPREME.brisa.weldCount));
      case 'tavio': {
        if (this.config.mode === 'PUZZLE' && this.difficulty.puzzleSwarmFix === false) return false;
        if (this.config.mode === 'SURVIVAL' && this.difficulty.survivalSwarmFix === false) return false;
        let worst: RAPIER.RigidBody | null = null;
        let max = -1;
        for (const b of seat.landed) {
          const r = b.rotation();
          const a = Math.acos(Math.min(1, Math.max(-1, 1 - 2 * (r.x * r.x + r.z * r.z))));
          if (a > max) { max = a; worst = b; }
        }
        if (!worst) return false;
        const t = worst.translation();
        worst.setTranslation({ x: t.x, y: t.y, z: 0 }, true);
        worst.setRotation(IDENTITY, true);
        worst.setLinvel({ x: 0, y: 0, z: 0 }, true);
        worst.setAngvel({ x: 0, y: 0, z: 0 }, true);
        this.teleported(worst);
        return;
      }
      case 'hugo': seat.forcedNext = 'I'; return;
      case 'ivo': {
        const top = [...seat.landed].sort((a, b) => b.translation().y - a.translation().y)
          .slice(0, SUPREME.ivo.realignCount);
        let moved = false;
        for (const b of top) {
          const s = this.supportOf(b, this.shapeOf(b).cells);
          if (!s) continue;
          const t = b.translation();
          const sx = s.translation().x;
          const x = sx + Math.round((t.x - sx) / PHYSICS.gridStep) * PHYSICS.gridStep;
          b.setTranslation({ x, y: t.y, z: t.z }, true);
          const v = b.linvel();
          b.setLinvel({ x: 0, y: v.y, z: v.z }, true);
          this.teleported(b);
          moved = true;
        }
        return moved; // nenhum bloco apoiado: sem efeito
      }
      case 'zeno':
        seat.fx.set('z-index', this.ticks(SUPREME.zeno.phaseSeconds));
        seat.phaseClear = seat.active ? { ...seat.active.body.translation() } : null;
        return;
      case 'bento': {
        const old = seat.history[0];
        if (!old) return false;
        let back = false;
        for (const { body, pos, rot } of old) {
          if (!seat.landed.includes(body)) continue; // bloco perdido nao volta
          body.setTranslation(pos, true);
          body.setRotation(rot, true);
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          this.teleported(body);
          back = true;
        }
        return back; // nenhum bloco a voltar: sem efeito
      }
      case 'otto': {
        // shortcut: viga no topo, centrada no pedestal, em vez de "entre as 2 colunas mais altas"; medir colunas se o jogo pedir.
        // R13 (#33): sem o null, towerHeight logo abaixo lia a viga ja removida (wasm 'unreachable').
        if (seat.bridge) { this.removeBody(seat.bridge); seat.bridge = null; }
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(seat.originX - 0.5, this.towerHeight(seat) + 0.5, 0),
        );
        const cells = [...PIECE_CELLS.I];
        for (const [x, y, z] of cells) {
          this.world.createCollider(
            RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5).setTranslation(x, y, z).setFriction(PHYSICS.baseFriction), body,
          );
        }
        const shape: BodyShape = { id: this.nextBodyId++, kind: 'I', cells };
        this.meta.set(body.handle, shape);
        this.shapeEvents.push(shape);
        seat.bridge = body;
        seat.fx.set('bridge', this.ticks((this.config.mode === 'PUZZLE' ? this.difficulty.puzzleBridgeSeconds : this.config.mode === 'SURVIVAL' ? this.difficulty.survivalBridgeSeconds : undefined) ?? SUPREME.otto.bridgeSeconds));
        return;
      }
      case 'dimas': seat.fx.set('laser', this.ticks(SUPREME.dimas.laserSeconds)); return;
      case 'ciro': seat.gateLeft = (this.config.mode === 'PUZZLE' ? this.difficulty.puzzleQualityGateBlocks : this.config.mode === 'SURVIVAL' ? this.difficulty.survivalQualityGateBlocks : undefined) ?? SUPREME.ciro.qualityGateBlocks; return;
      case 'jonas': seat.organizeTicks = this.ticks(SUPREME.jonas.organizeSeconds); return;
      case 'yara':
        if (!seat.mods.selfShield) return false; // R34: SURVIVAL Sexta 6 vagas, a light nao da escudo
        if (seat.shields >= SUPREME.yara.maxShields) return false; // escudo ja no maximo: nada a somar
        seat.shields = Math.min(seat.shields + 1, SUPREME.yara.maxShields);
        return;
      case 'nilo': seat.forcedNext = SUPREME.nilo.lightPiece; return;
      case 'lia': {
        // Mudanca de Requisito: a peca da vez troca de lugar com a 1a da fila (nasce de novo no alto, como no Hold).
        const p = seat.active;
        const next = seat.queue[0];
        if (!p || next === undefined) return false;
        seat.queue[0] = p.kind;
        if (p.jelly) seat.jellyNext = true; // a gelatina do Ciro segue para a peca que entra
        if (p.slow) seat.slowLeft++; // a prorrogacao do Pedro segue para a peca que entra
        this.removeBody(p.body);
        seat.piecesSpawned--; // a troca nao conta como peca nova
        this.spawn(seat, next);
        if (seat.active) seat.active.holdUsed = p.holdUsed;
        return;
      }
      // Acesso Remoto: a peca da vez vai, na altura em que esta, para o melhor encaixe (giro e coluna do bot).
      case 'rita': return this.placeBest(seat);
      case 'ari':
        // Piloto Automatico: a peca da vez e as seguintes (autopilotPieces no total) vao sozinhas ao encaixe e caem.
        seat.autopilotLeft = SUPREME.ari.autopilotPieces;
        if (seat.active) this.autopilot(seat);
        return;
      case 'vera': {
        // Despacho: arquiva as magias dark da propria vaga; a assinatura pendente sai e o hard drop pedido solta.
        const p = seat.active;
        const filed = FILED_FX.some((fx) => seat.fx.has(fx)) || seat.jellyNext || seat.forcedNext !== null || seat.fastTicks > 0
          || seat.slowInputTicks > 0 || seat.gustTicks > 0 || (!!p && (p.jelly || p.hardLockTicks > 0 || p.hardQueued));
        for (const fx of FILED_FX) seat.fx.delete(fx);
        seat.jellyNext = false;
        seat.forcedNext = null;
        seat.fastTicks = 0;
        seat.slowInputTicks = 0;
        if (seat.gustTicks > 0) {
          seat.gustTicks = 0;
          this.blow(seat);
        }
        if (p) {
          p.jelly = false;
          p.hardLockTicks = 0;
          if (p.hardQueued) seat.hard = true;
          p.hardQueued = false;
        }
        return filed; // nada a arquivar: sem efeito
      }
      case 'felix': {
        // Lastro: os blocos ja pousados passam a pesar `ballastMul` vezes a densidade base (lancar de novo nao dobra outra vez).
        const d = PHYSICS.baseDensity * SUPREME.felix.ballastMul;
        let heavier = false;
        for (const b of seat.landed) {
          for (let i = 0; i < b.numColliders(); i++) {
            const c = b.collider(i);
            if (c.density() < d) { c.setDensity(d); heavier = true; }
          }
        }
        return heavier; // torre vazia, ou ja com lastro: sem efeito
      }
      case 'gilda':
        // Fechamento do Balanco: todo bloco pousado da propria torre para na hora.
        if (seat.landed.length === 0) return false; // torre vazia: nada a parar
        for (const b of seat.landed) {
          b.setLinvel({ x: 0, y: 0, z: 0 }, true);
          b.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
        return;
      case 'pedro':
        // Prorrogacao: a peca da vez e as `slowNext` seguintes caem mais devagar.
        if (seat.active) seat.active.slow = true;
        seat.slowLeft = SUPREME.pedro.slowNext;
        return;
      case 'olga': seat.retort = true; return; // Reconvencao: a proxima magia dark recebida volta
      case 'mara': seat.recruitNext = true; return; // Recrutamento: a proxima peca e a que melhor encaixa
      case 'raul': {
        // Desconto: a peca da vez perde `discountCells` cubos (o mais alto que nao parte a peca; empate: maior x, depois maior z).
        const p = seat.active;
        if (!p) return false;
        const n = p.cells.length;
        for (let i = 0; i < SUPREME.raul.discountCells && p.cells.length > 1; i++) {
          const order = [...p.cells].sort((a, b) => b[1] - a[1] || b[0] - a[0] || b[2] - a[2]);
          const cut = order.find((c) => cellsConnected(p.cells.filter((x) => x !== c)));
          if (!cut) break;
          p.cells = p.cells.filter((x) => x !== cut);
        }
        this.buildColliders(p);
        return p.cells.length < n; // 1 cubo, ou todo corte parte a peca: sem efeito
      }
      case 'caio': {
        // Atalho: a peca da vez desce ate `shortcutMeters` acima do topo da torre (so desce; se nao couber, nada).
        const p = seat.active;
        if (!p) return false;
        const pos = p.body.translation();
        const to = { x: pos.x, y: this.topOfLanded(seat) + SUPREME.caio.shortcutMeters + 0.5 - Math.min(...p.cells.map((c) => c[1])), z: pos.z };
        if (to.y >= pos.y || !this.canPlace(p.cells, to, p.body)) return false;
        p.body.setTranslation(to, true);
        this.teleported(p.body);
        return;
      }
    }
  }

  /**
   * Rita e Ari: a peca ativa vai ao melhor encaixe (giro e coluna do bot), na altura em que esta. false = nao coube.
   * Com o giro travado (Daily Surpresa da Brisa) so muda a coluna: a peca fica no giro em que esta.
   */
  private placeBest(seat: SeatState): boolean {
    const p = seat.active;
    const plan = p && bestPlacement(this, seat, p.cells, seat.fx.has('rotation-lock') ? [] : this.difficulty.rotationAxes);
    if (!p || !plan) return false;
    const pos = { x: seat.originX + plan.x, y: p.body.translation().y, z: plan.z };
    if (!this.inLane(seat, plan.cells, pos) || !this.canPlace(plan.cells, pos, p.body)) return false;
    p.cells = [...plan.cells];
    this.buildColliders(p);
    p.body.setTranslation(pos, true);
    this.teleported(p.body);
    return true;
  }

  /** Ari (Piloto Automatico): gasta 1 peca do piloto; se couber no encaixe, ela vai para la e pede o hard drop (a assinatura da Vera ainda segura). */
  private autopilot(seat: SeatState): void {
    seat.autopilotLeft--;
    if (this.placeBest(seat)) this.hardDrop(seat, seat.active!);
  }

  /** Ari (Autocompletar): a peca nasce no giro do melhor encaixe, na coluna em que nasceu. */
  private autoOrient(seat: SeatState): void {
    const p = seat.active;
    const plan = p && bestPlacement(this, seat);
    if (!p || !plan) return;
    const pos = p.body.translation();
    if (!this.inLane(seat, plan.cells, pos) || !this.canPlace(plan.cells, pos, p.body)) return;
    p.cells = [...plan.cells];
    this.buildColliders(p);
  }

  /** Brisa light: junta fixa entre cada par seguido de corpos. */
  private weld(bodies: RAPIER.RigidBody[]): void {
    for (let i = 1; i < bodies.length; i++) {
      const a = bodies[i - 1]!;
      const b = bodies[i]!;
      const pa = a.translation();
      const pb = b.translation();
      // 2,5D: com os eixos travados nos DOIS corpos as linhas da junta ficam sem massa e o
      // solver explode quando outra peca empurra o par. O 1o corpo segue travado e a junta
      // mantem os outros no plano.
      if (this.difficulty.lockZ) {
        b.setEnabledTranslations(true, true, true, true);
        b.setEnabledRotations(true, true, true, true);
      }
      const inv = qconj(b.rotation());
      const anchor = qrot(inv, { x: pa.x - pb.x, y: pa.y - pb.y, z: pa.z - pb.z });
      this.world.createImpulseJoint(
        RAPIER.JointData.fixed({ x: 0, y: 0, z: 0 }, IDENTITY, anchor, qmul(inv, a.rotation())), a, b, true,
      );
    }
  }

  /** Metade dark no alvo. false = acertou sem efeito (sem peca, sem hold, torre vazia, nao coube): o evento leva `noEffect`. */
  private dark(t: SeatState, id: CharacterId, caster: Modifiers): boolean | void {
    switch (id) {
      case 'dorval': t.forcedNext = 'MEGA6'; return;
      case 'brisa': t.fx.set('rotation-lock', this.darkTicks(t, SUPREME.brisa.rotationLockSeconds)); return;
      case 'tavio': t.fx.set('fake-preview', this.darkTicks(t, SUPREME.tavio.fakePreviewSeconds)); return;
      case 'hugo': t.forcedNext = 'NFR8'; return;
      case 'ivo': t.fx.set('low-contrast', this.darkTicks(t, SUPREME.ivo.lowContrastSeconds)); return;
      case 'zeno': {
        let top: RAPIER.RigidBody | null = null;
        for (const b of t.landed) if (!top || b.translation().y > top.translation().y) top = b;
        if (!top) return false; // torre vazia: nada a empurrar
        top.applyImpulse({ x: SUPREME.zeno.pushSpeed * top.mass(), y: 0, z: 0 }, true);
        return;
      }
      case 'bento': {
        // N3: no 3D a peca vive ~2,1-2,5 s; 1,5 s de freeze deixava 0,63 s na Sexta 18h.
        const s = this.difficulty.lockZ ? SUPREME.bento.freezeSeconds : SUPREME.bento.freezeSeconds3D;
        t.lockedTicks = Math.max(t.lockedTicks, this.darkTicks(t, s));
        return;
      }
      case 'otto': t.fx.set('cors', this.darkTicks(t, SUPREME.otto.corsSeconds)); return;
      case 'dimas': t.fx.set('status-modal', this.darkTicks(t, SUPREME.dimas.statusModalSeconds)); return;
      case 'ciro': t.jellyNext = true; return;
      case 'jonas': {
        // Cabo: a peca ativa do alvo vai para o meio do pedestal (x e z), se couber. Senao, nada.
        const p = t.active;
        if (!p || !caster.rivalPull) return false;
        const pos = p.body.translation();
        const mid = { x: t.originX, y: pos.y, z: 0 };
        if ((pos.x === mid.x && pos.z === 0) || !this.canPlace(p.cells, mid, p.body)) return false; // ja no meio, ou nao cabe
        p.body.setTranslation(mid, true);
        this.teleported(p.body);
        return;
      }
      case 'yara': t.forcedNext = SUPREME.yara.darkPiece; return;
      case 'nilo': {
        // Refatoracao: a peca ativa do alvo volta `liftMeters` para o alto, se couber. Senao, nada.
        const p = t.active;
        if (!p) return false;
        const pos = p.body.translation();
        const up = { x: pos.x, y: pos.y + SUPREME.nilo.liftMeters, z: pos.z };
        if (!this.canPlace(p.cells, up, p.body)) return false;
        p.body.setTranslation(up, true);
        this.teleported(p.body);
        return;
      }
      case 'lia': {
        // Requisito mudou: a peca ativa do alvo gira 90 graus em z (se couber na faixa). Senao, nada.
        const p = t.active;
        if (!p) return false;
        let cells = p.cells;
        for (let i = 0; i < SUPREME.lia.darkTurns; i++) cells = rotateCells(cells, 'z', 1);
        if (!this.inLane(t, cells, p.body.translation()) || !this.canPlace(cells, p.body.translation(), p.body)) return false;
        p.cells = cells;
        this.buildColliders(p);
        return;
      }
      case 'rita': {
        // Chamado Transferido: a peca ativa do alvo vai para o hold dele (troca forcada; o hold da vez fica gasto).
        const p = t.active;
        if (!p || t.holds.length === 0) return false;
        p.holdUsed = false;
        this.hold(t, 0);
        return;
      }
      case 'ari': t.fx.set('context-switch', this.darkTicks(t, SUPREME.ari.injectionSeconds)); return;
      case 'vera': {
        // Falta Assinatura: a peca ativa do alvo espera a assinatura para o hard drop; a queda rapida em curso para e fica pedida.
        const p = t.active;
        if (!p) return false;
        p.hardLockTicks = Math.max(p.hardLockTicks, this.darkTicks(t, SUPREME.vera.signatureSeconds));
        if (t.hard) {
          t.hard = false;
          p.hardQueued = true;
        }
        return;
      }
      case 'felix':
        // Corte de verba: o alvo perde a carga guardada e o que ja juntou para a proxima.
        if (t.charge === 0 && t.chargeProgress === 0) return false; // nada a cortar
        t.charge = Math.max(0, t.charge - 1);
        t.chargeProgress = 0;
        return;
      case 'gilda': {
        // Baixa Contabil: o bloco mais alto da torre do alvo sai do jogo, sem contar como bloco perdido.
        let top = -1;
        let best = -Infinity;
        t.landed.forEach((b, i) => {
          for (const c of this.cellCenters(b)) if (c.y > best) { best = c.y; top = i; }
        });
        if (top < 0) return false;
        const [b] = t.landed.splice(top, 1);
        t.tied.delete(b!);
        this.removeBody(b!);
        return;
      }
      case 'pedro': t.fastTicks = Math.max(t.fastTicks, this.darkTicks(t, SUPREME.pedro.fastSeconds)); return;
      // Prazo em Dobro: mover e girar do alvo esperam `slowInputMul` vezes mais por `slowInputSeconds`.
      case 'olga': t.slowInputTicks = Math.max(t.slowInputTicks, this.darkTicks(t, SUPREME.olga.slowInputSeconds)); return;
      case 'mara':
        // Clima Tenso: rajada de vento na torre do alvo por `gustSeconds` (soma ao vento do episodio; a Pesquisa de Clima corta).
        t.gustTicks = Math.max(t.gustTicks, this.darkTicks(t, SUPREME.mara.gustSeconds));
        this.blow(t);
        return;
      case 'raul': {
        // Venda Casada: a peca ativa do alvo ganha `bundleCells` cubos colados (1o vizinho livre de cada cubo: em cima, direita, esquerda, embaixo).
        const p = t.active;
        if (!p) return false;
        const pos = p.body.translation();
        const dirs: Cell[] = this.difficulty.lockZ
          ? [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, -1, 0]]
          : [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
        const n = p.cells.length;
        for (let i = 0; i < SUPREME.raul.bundleCells; i++) {
          const has = new Set(p.cells.map(String));
          const add = p.cells.flatMap(([x, y, z]) => dirs.map(([dx, dy, dz]): Cell => [x + dx, y + dy, z + dz]))
            .find((c) => !has.has(String(c)) && this.inLane(t, [c], pos) && this.canPlace([c], pos, p.body));
          if (!add) break;
          p.cells = [...p.cells, add];
        }
        this.buildColliders(p);
        if (p.cells.length === n) return false; // sem vizinho livre: nenhum cubo colado
        this.copilot(t); // a sombra do Tavio passa a ter o cubo novo
        return;
      }
      case 'caio':
        // Estrada Esburacada: todo bloco pousado do alvo leva `bumpSpeed` m/s para cima (solavanco).
        if (t.landed.length === 0) return false; // torre vazia: nada a sacudir
        for (const b of t.landed) b.applyImpulse({ x: 0, y: SUPREME.caio.bumpSpeed * b.mass(), z: 0 }, true);
        return;
    }
  }

  /** Evento "magia dark recebida" (docs/0002 secao 6). */
  private darkReceived(t: SeatState): void {
    const cs = t.mods.contextSwitch;
    if (cs && t.lastDark !== null && this.tick - t.lastDark < this.ticks(cs.windowSeconds)) {
      // A inversao mais longa vale: os 2 s da reuniao nao encurtam os 3 s do Prompt Injection do Ari.
      t.fx.set('context-switch', Math.max(t.fx.get('context-switch') ?? 0, this.ticks(cs.seconds)));
    }
    t.lastDark = this.tick;
    const shift = t.mods.layoutShift;
    const p = t.active;
    if (shift > 0 && p) {
      const pos = p.body.translation();
      for (const dx of [shift, -shift]) {
        const next = { x: pos.x + dx, y: pos.y, z: pos.z };
        if (this.canPlace(p.cells, next, p.body)) {
          p.body.setTranslation(next, true);
          this.teleported(p.body);
          return;
        }
      }
    }
  }

  /** Marca o corpo para o proximo snapshot sair com `snap: true` (o cliente nao interpola). */
  private teleported(b: RAPIER.RigidBody): void {
    this.snapped.add(this.shapeOf(b).id);
  }

  /** Bento: guarda a pose dos corpos pousados, 1 entrada por tick, ate 3 s. */
  private recordHistory(): void {
    const keep = this.ticks(SUPREME.bento.rollbackSeconds);
    for (const seat of this.seats) {
      if (seat.character !== 'bento') continue;
      seat.history.push(seat.landed.map((body) => ({ body, pos: { ...body.translation() }, rot: { ...body.rotation() } })));
      if (seat.history.length > keep) seat.history.shift();
    }
  }

  private loseBlock(seat: SeatState): void {
    if (seat.gateLeft > 0) {
      seat.gateLeft--;
      return;
    }
    seat.lostBlocks++;
    this.events.push({ tick: this.tick, type: 'lost', from: seat.index });
    if (Number.isFinite(seat.lives)) {
      seat.lives--;
      if (seat.lives <= 0) this.eliminate(seat);
    }
    // Felix (Estorno): bloco perdido soma parte de um pouso a carga. Vaga eliminada nao ganha carga.
    if (seat.mods.lostChargeRefund > 0 && !seat.eliminated) this.addCharge(seat, this.mode.chargePerLand * seat.mods.lostChargeRefund);
    seat.penaltyPiecesLeft = seat.mods.lostBlockPenaltyPieces;
  }

  /** Vaga sai da partida por fora do jogo (AFK na sala). Sem efeito em vaga ja fora, que chegou, ou com partida decidida. */
  forfeit(index: number): void {
    const seat = this.seats[index];
    if (!seat || seat.eliminated || seat.finished || this.winner !== null) return;
    seat.forfeited = true;
    this.eliminate(seat);
  }

  /** B1 (auditoria r5): vaga fora sai sem peca ativa (nada congelado no ar); o input dela o step descarta. */
  private eliminate(seat: SeatState): void {
    seat.eliminated = true;
    this.startDuel();
    if (seat.active) {
      this.removeBody(seat.active.body);
      seat.active = null;
    }
  }

  /**
   * SURVIVAL com 6 ou 7 vagas: quando sobram 2 torres, vale `survivalDuel7p` da dificuldade.
   * R28 (#33): com 6 vagas a SURVIVAL Sexta passava de 180 s em 14 de 60 seeds; so o duelo (vidas iguais): 4 de 60.
   * Ver reports/septower-r28-survival-sexta-6p-duel.md. shortcut: o nome survivalDuel7p fica; vale com 6 e 7 vagas.
   */
  private startDuel(): void {
    const alive = this.seats.filter((s) => !s.eliminated);
    if (alive.length !== 2) return;
    // R36 (#100): com 3-5 vagas, quem sobra no duelo fica com pelo menos `duelLives` vidas (alonga a rodada, nao a 1a vida).
    const floor = this.seats.length < 6 && this.config.mode !== 'RACE' ? this.difficulty.duelLives?.[this.config.mode] : undefined;
    if (floor !== undefined) for (const s of alive) s.lives = Math.max(s.lives, floor);
    const duel = this.difficulty.survivalDuel7p;
    if (!duel || this.duel || this.config.mode !== 'SURVIVAL' || this.seats.length < 6) return;
    this.duel = true;
    if (duel.lives !== undefined) for (const s of alive) s.lives = Math.min(s.lives, duel.lives);
  }

  /**
   * Corpo pousado abaixo do abismo, ou fora da faixa da vaga (meio caminho ate o pedestal
   * vizinho), caiu da torre: sai como perdido. #59: sem a faixa, um bloco arremessado pousava
   * na torre vizinha, apoiava a torre dela e seguia contando altura aqui.
   */
  private dropLost(seat: SeatState): void {
    for (let i = seat.landed.length - 1; i >= 0; i--) {
      const b = seat.landed[i]!;
      const t = b.translation();
      if (t.y < PHYSICS.killPlaneY || Math.abs(t.x - seat.originX) > PHYSICS.seatSpacing / 2) {
        this.removeBody(b);
        seat.landed.splice(i, 1);
        // C1: a torre da vaga fora segue no jogo; bloco dela que sai da faixa sai sem custo.
        if (!seat.eliminated) this.loseBlock(seat);
      }
    }
    // A viga do Otto e fixa: sem nada da torre embaixo ela ficava no ar e segurava a pilha
    // de cima (#59, seed 99: viga a 9,46 m sobre um so andar no chao). Sem apoio, a viga sai.
    const bridge = seat.bridge;
    if (bridge && !this.bridgeSupported(seat, bridge)) {
      this.removeBody(bridge);
      seat.bridge = null;
      seat.fx.delete('bridge');
    }
  }

  /** Alguma celula pousada da vaga (ou o pedestal) encosta embaixo de alguma celula da viga. */
  private bridgeSupported(seat: SeatState, bridge: RAPIER.RigidBody): boolean {
    const beam = this.cellCenters(bridge);
    const bottom = bridge.translation().y - 0.5;
    if (bottom <= 0.25) return true;
    for (const b of seat.landed) {
      for (const c of this.cellCenters(b)) {
        if (c.y < bridge.translation().y && c.y + 0.5 >= bottom - 0.25 && beam.some((k) => Math.abs(k.x - c.x) < 1)) return true;
      }
    }
    return false;
  }

  step(): void {
    const dt = PHYSICS.dt;
    for (const seat of this.seats) this.tickFx(seat);
    for (const seat of this.seats) {
      // #161: a rajada da Mara corre tambem com a vaga fora (AFK, eliminada ou que chegou); senao a forca ficava na torre.
      if (seat.gustTicks > 0 && --seat.gustTicks === 0) this.blow(seat);
      if (seat.finished || seat.eliminated) {
        this.pending[seat.index]!.length = 0; // ninguem le: input de vaga fora nao acumula
        continue;
      }
      if (seat.lockedTicks > 0) seat.lockedTicks--;
      if (seat.fastTicks > 0) seat.fastTicks--;
      if (seat.slowInputTicks > 0) seat.slowInputTicks--;
      if (seat.magicCooldown > 0) seat.magicCooldown--;
      if (seat.cooldown > 0) seat.cooldown--;
      const queued = seat.active?.deferred.splice(0) ?? [];
      for (const cmd of [...queued, ...this.pending[seat.index]!.splice(0)]) this.apply(seat, cmd);

      const p = seat.active;
      if (p) {
        if (p.hardLockTicks > 0 && --p.hardLockTicks === 0 && p.hardQueued) seat.hard = true;
        const t = p.body.translation();
        const target = { x: t.x, y: t.y - this.fallSpeed(seat) * dt, z: t.z };
        if (seat.fx.has('z-index')) {
          // Zeno light: a peca para no ar enquanto atravessa.
        } else if (seat.atGoal && seat.finishTicks > 0) {
          // Auditoria 2 F1: com a contagem correndo a peca espera no alto. A queda (2,3-3,75 s) era
          // menor ou igual aos 3 s e cada pouso zerava a conta: torre de 40 m sem vencer. So durante a
          // contagem: segurar sempre que a torre passa da meta derrubava a Yara a 0,25x no winrate.
        } else if (target.y + Math.min(...p.cells.map((c) => c[1])) - 0.5 < PHYSICS.activeLostY) {
          // A4: abaixo da base do pedestal sem ter pousado, nada pega a peca. Sai ja, nao a -10 m.
          this.removeBody(p.body);
          seat.active = null;
          this.loseBlock(seat);
          if (!seat.eliminated) this.spawn(seat);
        } else if (this.canPlace(p.cells, target, p.body)) {
          p.body.setNextKinematicTranslation(target);
        } else {
          this.land(seat, p);
        }
      }

      this.tiltGuard(seat);
      this.tremor(seat);
      this.steady(seat);
    }

    this.trackStress();
    this.recordHistory();
    this.world.step();
    // Depois do step: a altura e a chegada leem so corpos que ainda estao na faixa da vaga.
    for (const seat of this.seats) if (!seat.finished) this.dropLost(seat);
    this.tick++;
    this.checkFinish();
  }

  private checkFinish(): void {
    if (this.winner !== null || !Number.isFinite(this.mode.goalHeight)) {
      this.checkSurvival();
      return;
    }
    let finishing: SeatState[] | null = null;
    for (const seat of this.seats) {
      if (seat.finished || seat.eliminated) continue;
      // Topo de tudo (barato) antes da busca da torre: a busca a cada tick deixou o CI 50% mais lento.
      const scan = this.topOfLanded(seat) >= this.mode.goalHeight ? this.towerScan(seat) : null;
      seat.atGoal = scan !== null && scan.h >= this.mode.goalHeight;
      // So os corpos ligados a torre: bloco ja caindo fora dela nao zera a conta (auditoria 2 F1).
      const stable = seat.atGoal && seat.landed.every((b, i) => {
        if (!scan!.on[i]) return true;
        const v = b.linvel();
        return Math.hypot(v.x, v.y, v.z) < 0.2;
      });
      if (stable) seat.finishTicks++;
      else seat.finishTicks = 0;
      const need = (this.mode.finishHoldSeconds + seat.mods.finishHoldExtraSeconds) * PHYSICS.tickHz;
      if (seat.finishTicks >= need) {
        seat.finished = true;
        (finishing ??= []).push(seat);
      }
    }
    if (finishing) this.winner = this.raceTieBreak(finishing).index;
    else if (this.tick >= this.mode.timeLimitSeconds * PHYSICS.tickHz) this.endNow();
  }

  /**
   * Fim forcado (tempo-limite da RACE ou botao Encerrar da TV): vence a torre mais alta entre
   * quem nao foi eliminado, com o mesmo desempate da chegada. Nao marca `finished`: ninguem chegou.
   */
  endNow(): void {
    if (this.winner !== null) return;
    const alive = this.seats.filter((s) => !s.eliminated);
    this.winner = this.raceTieBreak(alive.length ? alive : [...this.seats]).index;
  }

  /**
   * Quem cruza no mesmo tick: mais alto vence (em cm inteiros, para ruido de float nao decidir),
   * depois quem perdeu menos blocos, depois sorteio pela seed da partida. Nunca pelo indice da
   * vaga (antes a vaga 0 levava todo empate).
   */
  private raceTieBreak(finishing: SeatState[]): SeatState {
    const score = (s: SeatState) => [Math.round(this.towerHeight(s) * 100), -s.lostBlocks] as const;
    let best = [finishing[0]!];
    for (const s of finishing.slice(1)) {
      const [h, l] = score(s);
      const [bh, bl] = score(best[0]!);
      if (h > bh || (h === bh && l > bl)) best = [s];
      else if (h === bh && l === bl) best.push(s);
    }
    if (best.length === 1) return best[0]!;
    return best[new Rng((this.config.seed ^ 0x9e3779b9 ^ this.tick) >>> 0).int(best.length)]!;
  }

  /**
   * Vence a ultima de pe. R36: se as ultimas saem no mesmo tick (0 de pe), vence uma delas pela regra
   * do fim forcado: torre mais alta, depois menos blocos perdidos, depois sorteio pela seed. Elas cairam
   * juntas, entao a torre decide, como no Encerrar. Antes a partida seguia sem vencedor ate o teto.
   * Quem saiu por AFK nao concorre: parado nunca vence; so AFK no fim = sem vencedor.
   */
  private checkSurvival(): void {
    if (this.winner !== null || this.seats.length < 2) return;
    const alive = this.seats.filter((s) => !s.eliminated);
    if (alive.length === 1) this.winner = alive[0]!.index;
    else if (alive.length === 0) {
      const last = (this.standing ?? this.seats).filter((s) => !s.forfeited);
      if (last.length) this.winner = this.raceTieBreak(last).index;
    }
    this.standing = alive;
  }

  run(ticks: number): void {
    for (let i = 0; i < ticks; i++) this.step();
  }

  /** Visao serializavel (arena renderiza disso; nada de fisica no cliente). */
  view(seat: SeatState): BodyView[] {
    return this.bodiesOf(seat).map((b) => {
      const t = b.translation();
      const r = b.rotation();
      const { kind, cells } = this.shapeOf(b);
      return { cells, kind, pos: { x: t.x, y: t.y, z: t.z }, rot: { x: r.x, y: r.y, z: r.z, w: r.w } };
    });
  }

  private bodiesOf(seat: SeatState): RAPIER.RigidBody[] {
    const out = seat.active ? [...seat.landed, seat.active.body] : [...seat.landed];
    if (seat.bridge) out.push(seat.bridge);
    return out;
  }

  /** Estado da partida para a rede: so pose por corpo; a forma vai em shapes(). */
  /**
   * `consume = false`: copia para quem chega no meio (arena nova) sem esvaziar os eventos
   * e as marcas de teleporte que o proximo broadcast ainda vai levar.
   */
  snapshot(consume = true): MatchSnapshot {
    const seats = this.seats.map((s) => this.seatSnapshot(s));
    const events = consume ? this.events : [];
    if (consume) {
      this.events = [];
      this.snapped.clear();
    }
    return { tick: this.tick, winner: this.winner, seats, events };
  }

  private seatSnapshot(seat: SeatState): SeatSnapshot {
    const bodies: BodySnapshot[] = this.bodiesOf(seat).map((b) => {
      const t = b.translation();
      const r = b.rotation();
      const { id, kind } = this.shapeOf(b);
      const out: BodySnapshot = { id, kind, pos: { x: t.x - seat.originX, y: t.y, z: t.z }, rot: { x: r.x, y: r.y, z: r.z, w: r.w } };
      if (this.snapped.has(id)) out.snap = true;
      return out;
    });
    const out: SeatSnapshot = {
      index: seat.index,
      character: seat.character,
      lives: Number.isFinite(seat.lives) ? seat.lives : null,
      lostBlocks: seat.lostBlocks,
      piecesSpawned: seat.piecesSpawned,
      height: this.towerHeight(seat),
      queue: [...seat.queue],
      holds: [...seat.holds],
      finished: seat.finished,
      eliminated: seat.eliminated,
      lockedTicks: seat.lockedTicks,
      effects: this.effectsOf(seat),
      magic: { charge: seat.charge, progress: seat.chargeProgress, cooldownTicks: seat.magicCooldown, shield: seat.shields > 0 },
      bodies,
    };
    const hint = seat.active?.placementHint;
    if (hint && this.copilotActive(seat)) out.placementHint = hint;
    return out;
  }

  /** Flags de efeito para o cliente desenhar (review #17). ticksLeft -1 = permanente. */
  private effectsOf(seat: SeatState): EffectFlag[] {
    const out: EffectFlag[] = [];
    if (seat.mods.jsonTerminal) out.push({ id: 'json-terminal', ticksLeft: -1 });
    if (seat.tiltTicks > 0) out.push({ id: 'crisis', ticksLeft: seat.tiltTicks });
    if (seat.tremorTicks > 0) out.push({ id: 'pixel-tremor', ticksLeft: seat.tremorTicks });
    if (seat.active && seat.active.hardLockTicks > 0) out.push({ id: 'adr-review', ticksLeft: seat.active.hardLockTicks });
    if (seat.mods.stressVision) {
      for (const [id, ticksLeft] of this.stress) out.push({ id: `stress:${id}`, ticksLeft });
    }
    for (const [id, ticksLeft] of seat.fx) out.push({ id, ticksLeft });
    if (seat.gateLeft > 0) out.push({ id: 'quality-gate', ticksLeft: -1 });
    if (seat.jellyNext || seat.active?.jelly) out.push({ id: 'jelly', ticksLeft: -1 });
    return out;
  }

  /**
   * Alvos validos de magia dark para a vaga (docs/0002 secao 3): outra vaga, nao eliminada e
   * nao finalizada. O servidor manda isto ao celular e recusa o resto com `bad_target`.
   */
  targetsOf(index: number): number[] {
    return this.seats.filter((s) => s.index !== index && !s.eliminated && !s.finished).map((s) => s.index);
  }

  /** Formas novas ou mudadas desde a ultima chamada (corpo novo ou giro). */
  shapes(): BodyShape[] {
    const out = this.shapeEvents;
    this.shapeEvents = [];
    return out;
  }

  /** Todas as formas vivas (cliente que entra no meio da partida). */
  allShapes(): BodyShape[] {
    return [...this.meta.values()];
  }

  /** Corpos com forma registrada (para provar que o mapa nao vaza). */
  get trackedBodies(): number {
    return this.meta.size;
  }

  /** Impressao digital do estado, para provar determinismo. */
  fingerprint(): string {
    const parts: string[] = [];
    this.world.forEachRigidBody((b) => {
      const t = b.translation();
      const r = b.rotation();
      parts.push([t.x, t.y, t.z, r.x, r.y, r.z, r.w].map((n) => n.toFixed(9)).join(','));
    });
    return parts.join('|');
  }

  free(): void {
    this.world.free();
  }
}
