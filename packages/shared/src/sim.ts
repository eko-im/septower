import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { MAX_SEATS, PHYSICS } from './constants.js';
import { PIECE_CELLS, PieceBag, rotateCells, type Cell, type PieceKind } from './pieces.js';
import type { Command } from './protocol.js';
import { Rng } from './rng.js';
import { resolveModifiers, type CharacterId, type Modifiers } from './roster.js';
import {
  DIFFICULTIES, EPISODES, MODES,
  type Difficulty, type DifficultyId, type Episode, type EpisodeId, type ModeId, type ModeRules, type ThemeId,
} from './rules.js';
import type { BodyShape, BodySnapshot, EffectFlag, MatchSnapshot, SeatSnapshot } from './view.js';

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
  /** Frederico: ticks em que o hard drop desta peca e ignorado. */
  hardLockTicks: number;
}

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
  finished: boolean;
  eliminated: boolean;
  /** Lauma: ticks restantes de amortecimento e de recarga. */
  tiltTicks: number;
  tiltCooldown: number;
  /** Pablo: ticks restantes de tremor. */
  tremorTicks: number;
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
  private readonly pending: Command[][];
  /** Por handle do Rapier. Apagado no remove: o Rapier reusa handles. */
  private readonly meta = new Map<number, BodyShape>();
  private nextBodyId = 1;
  private shapeEvents: BodyShape[] = [];
  private readonly cellShape: RAPIER.Cuboid;
  /** Aurelio: ticks restantes da marca de stress, por id de corpo. */
  private readonly stress = new Map<number, number>();

  constructor(readonly config: MatchConfig) {
    if (config.seats.length < 1 || config.seats.length > MAX_SEATS) {
      throw new Error(`vagas devem ser 1..${MAX_SEATS}`);
    }
    this.difficulty = DIFFICULTIES[config.difficulty];
    this.episode = EPISODES[config.episode];
    this.mode = MODES[config.mode];
    this.world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 });
    this.world.timestep = PHYSICS.dt;
    const q = PHYSICS.queryHalfExtent;
    this.cellShape = new RAPIER.Cuboid(q, q, q);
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
    const mods = resolveModifiers(character);
    // Mesma seed para todas as vagas: todos recebem a mesma sequencia de pecas.
    const bag = new PieceBag(new Rng(this.config.seed));
    const seat: SeatState = {
      index, character, mods, originX, bag,
      queue: [], holds: Array.from({ length: mods.holdSlots }, () => null),
      active: null, landed: [],
      piecesSpawned: 0, lostBlocks: 0,
      lives: this.mode.lives, cooldown: 0, lockedTicks: 0,
      soft: false, hard: false, penaltyPiecesLeft: 0,
      finishTicks: 0, finished: false, eliminated: false,
      tiltTicks: 0, tiltCooldown: 0, tremorTicks: 0,
    };
    for (let i = 0; i < mods.previewCount; i++) seat.queue.push(bag.next());
    return seat;
  }

  /** Altura do topo da torre (m acima do pedestal). Aproximacao: centro do cubo + 0.5. */
  towerHeight(seat: SeatState): number {
    let h = 0;
    for (const b of seat.landed) {
      for (let i = 0; i < b.numColliders(); i++) {
        h = Math.max(h, b.collider(i).translation().y + 0.5);
      }
    }
    return h;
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
    const every = seat.mods.megaPieceEvery;
    if (every > 0 && (seat.piecesSpawned + 1) % every === 0) return 'MEGA6';
    seat.queue.push(seat.bag.next());
    return seat.queue.shift()!;
  }

  private spawn(seat: SeatState, forced?: PieceKind): void {
    const kind = forced ?? this.nextKind(seat);
    seat.piecesSpawned++;
    const y = this.towerHeight(seat) + PHYSICS.spawnClearance;
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(seat.originX, y, 0),
    );
    const cells = [...PIECE_CELLS[kind]];
    const penalized = seat.penaltyPiecesLeft > 0;
    if (penalized) seat.penaltyPiecesLeft--;
    const lock = seat.mods.hardDropLock;
    const hardLockTicks = lock && seat.piecesSpawned % lock.every === 0 ? Math.round(lock.seconds * PHYSICS.tickHz) : 0;
    seat.active = { kind, cells, body, colliders: [], rotations: 0, holdUsed: false, penalized, hardLockTicks };
    this.buildColliders(seat.active);
  }

  private buildColliders(p: ActivePiece): void {
    for (const c of p.colliders) this.world.removeCollider(c, false);
    p.colliders = p.cells.map(([x, y, z]) =>
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5)
          .setTranslation(x, y, z)
          .setFriction(PHYSICS.baseFriction)
          .setDensity(PHYSICS.baseDensity),
        p.body,
      ),
    );
    // Id proprio e crescente: um handle reusado nunca herda a forma de um corpo velho.
    const id = this.meta.get(p.body.handle)?.id ?? this.nextBodyId++;
    const shape: BodyShape = { id, kind: p.kind, cells: p.cells };
    this.meta.set(p.body.handle, shape);
    this.shapeEvents.push(shape);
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
    if (seat.hard) return PHYSICS.hardDropSpeed;
    let v = PHYSICS.baseFallSpeed * this.difficulty.fallSpeedMul * seat.mods.fallSpeedMul;
    if (seat.active?.penalized) v *= seat.mods.lostBlockPenaltyFallMul;
    if (seat.soft) v *= PHYSICS.softDropMultiplier;
    return v;
  }

  push(seatIndex: number, cmd: Command): void {
    const q = this.pending[seatIndex];
    if (!q) throw new Error(`vaga invalida: ${seatIndex}`);
    q.push(cmd);
  }

  private apply(seat: SeatState, cmd: Command): void {
    const p = seat.active;
    if (!p || seat.lockedTicks > 0) return;
    switch (cmd.t) {
      case 'soft': seat.soft = cmd.on; return;
      case 'hard': if (p.hardLockTicks === 0) seat.hard = true; return;
      case 'hold': return this.hold(seat, cmd.slot);
      case 'move': {
        if (seat.cooldown > 0) return;
        const dz = this.difficulty.lockZ ? 0 : cmd.dz;
        const t = p.body.translation();
        const next = { x: t.x + cmd.dx * PHYSICS.gridStep, y: t.y, z: t.z + dz * PHYSICS.gridStep };
        if (this.canPlace(p.cells, next, p.body)) p.body.setTranslation(next, true);
        seat.cooldown = this.cooldownTicks(seat);
        return;
      }
      case 'rotate': {
        if (seat.cooldown > 0 || !this.difficulty.rotationAxes.includes(cmd.axis)) return;
        p.rotations++;
        const limit = seat.mods.rotationRateLimit;
        if (limit > 0 && p.rotations > limit) {
          seat.lockedTicks = Math.round(seat.mods.rateLimitLockSeconds * PHYSICS.tickHz);
          return;
        }
        const cells = rotateCells(p.cells, cmd.axis, cmd.dir);
        if (this.canPlace(cells, p.body.translation(), p.body)) {
          p.cells = cells;
          this.buildColliders(p);
        }
        seat.cooldown = this.cooldownTicks(seat);
        return;
      }
    }
  }

  /** Ticks de espera entre mover/girar para a vaga, ja com os efeitos do elenco. */
  cooldownTicks(seat: SeatState): number {
    let mul = seat.mods.inputCooldownMul;
    if (seat.mods.highCooldownMul !== 1 && this.towerHeight(seat) >= this.lowMassLimit(seat)) mul *= seat.mods.highCooldownMul;
    return Math.max(1, Math.round(PHYSICS.inputCooldownTicks * mul));
  }

  private hold(seat: SeatState, slot: number): void {
    const p = seat.active;
    if (!p || p.holdUsed || slot >= seat.holds.length) return;
    const stored = seat.holds[slot] ?? null;
    seat.holds[slot] = p.kind;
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
    if (this.difficulty.lockZ) {
      p.body.setEnabledTranslations(true, true, false, true);
      p.body.setEnabledRotations(false, false, true, true);
    }
    const low = p.body.translation().y < this.lowMassLimit(seat);
    const density = PHYSICS.baseDensity * (low ? seat.mods.lowMassMul : 1);
    const snap = seat.mods.gridSnap;
    let frictionMul = this.episode.frictionMul;
    if (snap) {
      if (this.alignedToSupport(p, snap.tolerance)) frictionMul *= snap.frictionMul;
      else seat.tremorTicks = Math.round(snap.tremorSeconds * PHYSICS.tickHz);
    }
    for (const c of p.colliders) {
      c.setDensity(density);
      c.setFriction(PHYSICS.baseFriction * frictionMul);
    }
    seat.landed.push(p.body);
    seat.active = null;
    seat.hard = false;
    this.spawn(seat);
  }

  /**
   * Pablo (docs/0002): a peca pousa alinhada quando o deslocamento x/z ate o corpo que a apoia
   * (pedestal ou bloco) fica a `tol` de um multiplo de 0,5 m. Apoio = 1o colisor logo abaixo de
   * uma celula, na ordem das celulas.
   * shortcut: ignora o giro do apoio; trocar por pose relativa completa se apoio girado contar.
   */
  private alignedToSupport(p: ActivePiece, tol: number): boolean {
    const t = p.body.translation();
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    let support: RAPIER.RigidBody | null = null;
    for (const [cx, cy, cz] of p.cells) {
      this.world.intersectionsWithShape(
        { x: t.x + cx, y: t.y + cy - 0.5, z: t.z + cz }, rot, this.cellShape,
        (c) => { support = c.parent(); return support === null; },
        undefined, undefined, undefined, p.body,
      );
      if (support) break;
    }
    if (!support) return true;
    const s = (support as RAPIER.RigidBody).translation();
    const off = (d: number) => Math.abs(d - Math.round(d / PHYSICS.gridStep) * PHYSICS.gridStep);
    return off(t.x - s.x) <= tol && off(t.z - s.z) <= tol;
  }

  /** Lauma: liga/mantem/desliga o amortecimento da torre. */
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

  /** Pablo: pulsos laterais de sinal alternado na torre inteira. */
  private tremor(seat: SeatState): void {
    const g = seat.mods.gridSnap;
    if (!g || seat.tremorTicks === 0) return;
    if (seat.tremorTicks % g.tremorPeriodTicks === 0) {
      const sign = (seat.tremorTicks / g.tremorPeriodTicks) % 2 === 0 ? 1 : -1;
      for (const b of seat.landed) b.applyImpulse({ x: sign * g.tremorImpulse * b.mass(), y: 0, z: 0 }, true);
    }
    seat.tremorTicks--;
  }

  /** Aurelio: renova a marca de corpos girando acima do limiar; as outras contam para baixo. */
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

  private loseBlock(seat: SeatState): void {
    seat.lostBlocks++;
    if (Number.isFinite(seat.lives)) {
      seat.lives--;
      if (seat.lives <= 0) seat.eliminated = true;
    }
    seat.penaltyPiecesLeft = seat.mods.lostBlockPenaltyPieces;
  }

  step(): void {
    const dt = PHYSICS.dt;
    const wind = this.episode.windForcePerCell * this.difficulty.windMul;
    for (const seat of this.seats) {
      if (seat.finished || seat.eliminated) continue;
      if (seat.lockedTicks > 0) seat.lockedTicks--;
      if (seat.cooldown > 0) seat.cooldown--;
      for (const cmd of this.pending[seat.index]!.splice(0)) this.apply(seat, cmd);

      const p = seat.active;
      if (p) {
        if (p.hardLockTicks > 0) p.hardLockTicks--;
        const t = p.body.translation();
        const target = { x: t.x, y: t.y - this.fallSpeed(seat) * dt, z: t.z };
        if (target.y < PHYSICS.killPlaneY) {
          this.removeBody(p.body);
          seat.active = null;
          this.loseBlock(seat);
          this.spawn(seat);
        } else if (this.canPlace(p.cells, target, p.body)) {
          p.body.setNextKinematicTranslation(target);
        } else {
          this.land(seat, p);
        }
      }

      for (let i = seat.landed.length - 1; i >= 0; i--) {
        const b = seat.landed[i]!;
        b.resetForces(true);
        if (wind !== 0) b.addForce({ x: wind * b.numColliders(), y: 0, z: 0 }, true);
        if (b.translation().y < PHYSICS.killPlaneY) {
          this.removeBody(b);
          seat.landed.splice(i, 1);
          this.loseBlock(seat);
        }
      }
      this.tiltGuard(seat);
      this.tremor(seat);
    }

    this.trackStress();
    this.world.step();
    this.tick++;
    this.checkFinish();
  }

  private checkFinish(): void {
    if (this.winner !== null || !Number.isFinite(this.mode.goalHeight)) {
      this.checkSurvival();
      return;
    }
    for (const seat of this.seats) {
      if (seat.finished || seat.eliminated) continue;
      const stable = seat.landed.every((b) => {
        const v = b.linvel();
        return Math.hypot(v.x, v.y, v.z) < 0.2;
      });
      if (stable && this.towerHeight(seat) >= this.mode.goalHeight) seat.finishTicks++;
      else seat.finishTicks = 0;
      const need = (this.mode.finishHoldSeconds + seat.mods.finishHoldExtraSeconds) * PHYSICS.tickHz;
      if (seat.finishTicks >= need) {
        seat.finished = true;
        this.winner ??= seat.index;
      }
    }
  }

  private checkSurvival(): void {
    if (this.winner !== null || this.seats.length < 2) return;
    const alive = this.seats.filter((s) => !s.eliminated);
    if (alive.length === 1) this.winner = alive[0]!.index;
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
    return seat.active ? [...seat.landed, seat.active.body] : seat.landed;
  }

  /** Estado da partida para a rede: so pose por corpo; a forma vai em shapes(). */
  snapshot(): MatchSnapshot {
    // shortcut: events ainda vazio; o PR do sim de magia (round 3) acumula e esvazia aqui.
    return { tick: this.tick, winner: this.winner, seats: this.seats.map((s) => this.seatSnapshot(s)), events: [] };
  }

  private seatSnapshot(seat: SeatState): SeatSnapshot {
    const bodies: BodySnapshot[] = this.bodiesOf(seat).map((b) => {
      const t = b.translation();
      const r = b.rotation();
      const { id, kind } = this.shapeOf(b);
      return { id, kind, pos: { x: t.x - seat.originX, y: t.y, z: t.z }, rot: { x: r.x, y: r.y, z: r.z, w: r.w } };
    });
    return {
      index: seat.index,
      character: seat.character,
      lives: Number.isFinite(seat.lives) ? seat.lives : null,
      lostBlocks: seat.lostBlocks,
      height: this.towerHeight(seat),
      queue: [...seat.queue],
      holds: [...seat.holds],
      finished: seat.finished,
      eliminated: seat.eliminated,
      lockedTicks: seat.lockedTicks,
      effects: this.effectsOf(seat),
      magic: { charge: 0, progress: 0, cooldownTicks: 0, shield: false },
      bodies,
    };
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
