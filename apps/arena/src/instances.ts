// Snapshot -> matrizes de thin instance (pura, sem Babylon). Um cubo por celula de cada corpo.
// Formato das matrizes = Babylon (16 floats, linhas = eixos, translacao em [12..14]).
import { effectBase, type BodyShape, type BodySnapshot, type MatchSnapshot, type PieceKind } from '@septower/shared/view';
import type { SeatPlace } from './layout.js';
import { nlerpQuat, lerpVec, type Quat, type Vec3 } from './interp.js';
import { PHYSICS } from './shared.js';
import { effectVisual, type Tint } from './look.js';

/** Grupos de material por tema: arcane = pedra / madeira / cristal; datacenter = rack / container / neon. */
export type Group = 0 | 1 | 2;
export const GROUP_OF: Readonly<Record<PieceKind, Group>> = {
  I: 0, L: 0, J: 0,
  O: 1, S: 1, Z: 1,
  T: 2, MEGA6: 2, NFR8: 1,
};

/** Cor base por tipo (rgb linear 0..1). O material do grupo da o acabamento. */
export const KIND_COLOR: Readonly<Record<PieceKind, readonly [number, number, number]>> = {
  I: [0.55, 0.6, 0.68], L: [0.62, 0.55, 0.48], J: [0.48, 0.52, 0.6],
  O: [0.78, 0.52, 0.28], S: [0.55, 0.7, 0.35], Z: [0.75, 0.35, 0.3],
  T: [0.55, 0.35, 0.9], MEGA6: [0.95, 0.75, 0.2], NFR8: [0.9, 0.9, 0.95],
};
export const STRESS_COLOR: readonly [number, number, number] = [1.6, 0.05, 0.05];
/** Brisa light: blocos soldados ganham brilho de solda (ouro quente, o bloom pega). */
export const WELD_COLOR: readonly [number, number, number] = [1.5, 1.05, 0.35];
/** Teleporte (ROLLBACK, realinhar, endireitar, CLS): o corpo acende branco e apaga em FLASH_MS. */
export const FLASH_COLOR: readonly [number, number, number] = [2.2, 2.2, 2.5];

/** Lado visual do cubo: um pouco menor que 1 m para as juntas aparecerem. */
export const CUBE_SCALE = 0.94;

export class InstanceBatch {
  count = 0;
  matrices: Float32Array;
  colors: Float32Array;
  constructor(public capacity = 256) {
    this.matrices = new Float32Array(capacity * 16);
    this.colors = new Float32Array(capacity * 4);
  }
  /** Cresce em dobro (raro: so quando a torre passa da capacidade). Devolve true se trocou o buffer. */
  ensure(n: number): boolean {
    if (n <= this.capacity) return false;
    let c = this.capacity;
    while (c < n) c *= 2;
    const m = new Float32Array(c * 16);
    m.set(this.matrices);
    const k = new Float32Array(c * 4);
    k.set(this.colors);
    this.matrices = m;
    this.colors = k;
    this.capacity = c;
    return true;
  }
}

/** Ids de corpos com a marca de stress do Ciro (`stress:<id>` em qualquer vaga). */
export function collectStress(snap: MatchSnapshot, out: Set<number>): Set<number> {
  out.clear();
  for (const seat of snap.seats) {
    for (const e of seat.effects) {
      if (effectBase(e.id) === 'stress') {
        const id = Number(e.id.slice(7));
        if (Number.isInteger(id)) out.add(id);
      }
    }
  }
  return out;
}

/** Tinta de cada vaga a partir dos efeitos (o ultimo efeito com tinta vence). */
export function collectTints(snap: MatchSnapshot, out: (Tint | null)[]): (Tint | null)[] {
  out.length = 0;
  for (const seat of snap.seats) {
    let t: Tint | null = null;
    for (const e of seat.effects) t = effectVisual(effectBase(e.id)).tint ?? t;
    out[seat.index] = t;
  }
  return out;
}

/** Cor final de um cubo: tipo, depois tinta da vaga. Stress vence tudo. */
export function tintColor(base: readonly [number, number, number], tint: Tint | null, out: [number, number, number]): [number, number, number] {
  const [r, g, b] = base;
  if (tint === 'gray') { const l = 0.3 * r + 0.59 * g + 0.11 * b; out[0] = out[1] = out[2] = l; }
  else if (tint === 'dim') { out[0] = 0.45 + (r - 0.45) * 0.25; out[1] = 0.45 + (g - 0.45) * 0.25; out[2] = 0.45 + (b - 0.45) * 0.25; }
  else if (tint === 'jelly') { out[0] = r * 0.4; out[1] = 0.4 + g * 0.8; out[2] = b * 0.4; }
  else { out[0] = r; out[1] = g; out[2] = b; }
  return out;
}

export function indexBodies(snap: MatchSnapshot | null, out: Map<number, BodySnapshot>): Map<number, BodySnapshot> {
  out.clear();
  if (snap) for (const seat of snap.seats) for (const b of seat.bodies) out.set(b.id, b);
  return out;
}

/** Erro acima disto entre 2 snapshots (33 ms) e teleporte (ROLLBACK, realinhar): salta, nao desliza (review r3 #7). */
export const JUMP_METERS = 0.4;
/**
 * Salto = `b` longe de onde o corpo iria. Com o snapshot de antes (`a0`), "onde iria" = a + (a - a0):
 * hard drop a 30 m/s anda 1 m por snapshot e continua liso; teleporte a partir do repouso salta.
 * Sem `a0` (corpo novo), compara com `a` direto.
 */
export function isJump(a: Vec3, b: Vec3, a0?: Vec3): boolean {
  const px = a0 ? 2 * a.x - a0.x : a.x, py = a0 ? 2 * a.y - a0.y : a.y, pz = a0 ? 2 * a.z - a0.z : a.z;
  const dx = b.x - px, dy = b.y - py, dz = b.z - pz;
  return dx * dx + dy * dy + dz * dz > JUMP_METERS * JUMP_METERS;
}

// Rascunhos reutilizados: nada e alocado por quadro.
const pos: Vec3 = { x: 0, y: 0, z: 0 };
const rot: Quat = { x: 0, y: 0, z: 1, w: 0 };
const rgb: [number, number, number] = [0, 0, 0];

export interface FillInput {
  next: MatchSnapshot;
  prevById: ReadonlyMap<number, BodySnapshot>;
  /** Snapshot antes do prev (para separar movimento rapido de teleporte). */
  prev2ById: ReadonlyMap<number, BodySnapshot>;
  alpha: number;
  places: readonly SeatPlace[];
  shapes: ReadonlyMap<number, BodyShape>;
  stress: ReadonlySet<number>;
  /** Tinta por indice de vaga (collectTints). */
  tints: readonly (Tint | null)[];
  /** Multiplicador de cor por lote (ThemeLook.groups[].boost). */
  boost: readonly [number, number, number];
  /** Corpos soldados (CueTracker.welded). */
  welded?: ReadonlySet<number>;
  /** 0..1 de brilho de teleporte por corpo (CueTracker.flash). */
  flash?: (id: number) => number;
}

/** Cor do corpo: stress vence; depois teleporte (mistura ate branco), solda, tinta da vaga. */
export function bodyColor(id: number, kind: PieceKind, tint: Tint | null, stress: ReadonlySet<number>, welded: ReadonlySet<number> | undefined, flash: number, out: [number, number, number]): readonly [number, number, number] {
  if (stress.has(id)) return STRESS_COLOR;
  const base = welded?.has(id) ? WELD_COLOR : KIND_COLOR[kind];
  tintColor(base, tint, out);
  if (flash > 0) for (let i = 0; i < 3; i++) out[i] = out[i]! + (FLASH_COLOR[i]! - out[i]!) * flash;
  return out;
}

/** Preenche os 3 lotes. Devolve quantos cubos foram escritos. */
export function fillInstances(input: FillInput, batches: readonly [InstanceBatch, InstanceBatch, InstanceBatch]): number {
  const { next, prevById, prev2ById, alpha, places, shapes, stress, tints, boost, welded, flash } = input;
  for (const b of batches) b.count = 0;
  const s = CUBE_SCALE * PHYSICS.cellSize;
  for (const seat of next.seats) {
    const place = places[seat.index];
    if (!place) continue;
    const cy = Math.cos(place.yaw), sy = Math.sin(place.yaw);
    for (const body of seat.bodies) {
      const shape = shapes.get(body.id);
      // Sem forma ainda (mensagem `shapes` atrasada): nao desenha em vez de chutar a forma.
      if (!shape) continue;
      const prev = prevById.get(body.id);
      // Teleporte: `snap` do servidor ou salto medido. Nos dois, desenha direto em `body`.
      if (prev && !body.snap && !isJump(prev.pos, body.pos, prev2ById.get(body.id)?.pos)) {
        lerpVec(prev.pos, body.pos, alpha, pos);
        nlerpQuat(prev.rot, body.rot, alpha, rot);
      } else {
        lerpVec(body.pos, body.pos, 1, pos);
        nlerpQuat(body.rot, body.rot, 1, rot);
      }
      const { x: qx, y: qy, z: qz, w: qw } = rot;
      // Eixos do corpo (linhas da matriz de rotacao do quaternion).
      const ax = 1 - 2 * (qy * qy + qz * qz), ay = 2 * (qx * qy + qz * qw), az = 2 * (qx * qz - qy * qw);
      const bx = 2 * (qx * qy - qz * qw), by = 1 - 2 * (qx * qx + qz * qz), bz = 2 * (qy * qz + qx * qw);
      const cx = 2 * (qx * qz + qy * qw), cyv = 2 * (qy * qz - qx * qw), cz = 1 - 2 * (qx * qx + qy * qy);
      // Giro da vaga em y aplicado aos eixos: (x, z) -> (x cos + z sin, -x sin + z cos).
      const r0x = ax * cy + az * sy, r0z = -ax * sy + az * cy;
      const r1x = bx * cy + bz * sy, r1z = -bx * sy + bz * cy;
      const r2x = cx * cy + cz * sy, r2z = -cx * sy + cz * cy;
      const group = GROUP_OF[shape.kind];
      const batch = batches[group];
      const k0 = boost[group];
      batch.ensure(batch.count + shape.cells.length);
      const col = bodyColor(body.id, shape.kind, tints[seat.index] ?? null, stress, welded, flash ? flash(body.id) : 0, rgb);
      for (const cell of shape.cells) {
        const lx = cell[0] * PHYSICS.cellSize, ly = cell[1] * PHYSICS.cellSize, lz = cell[2] * PHYSICS.cellSize;
        // Posicao local a vaga = pos + R(q) * celula.
        const px = pos.x + lx * ax + ly * bx + lz * cx;
        const py = pos.y + lx * ay + ly * by + lz * cyv;
        const pz = pos.z + lx * az + ly * bz + lz * cz;
        const m = batch.matrices, o = batch.count * 16;
        m[o] = r0x * s; m[o + 1] = ay * s; m[o + 2] = r0z * s; m[o + 3] = 0;
        m[o + 4] = r1x * s; m[o + 5] = by * s; m[o + 6] = r1z * s; m[o + 7] = 0;
        m[o + 8] = r2x * s; m[o + 9] = cyv * s; m[o + 10] = r2z * s; m[o + 11] = 0;
        m[o + 12] = place.x + px * cy + pz * sy;
        m[o + 13] = py;
        m[o + 14] = place.z - px * sy + pz * cy;
        m[o + 15] = 1;
        const c = batch.colors, k = batch.count * 4;
        c[k] = col[0] * k0; c[k + 1] = col[1] * k0; c[k + 2] = col[2] * k0; c[k + 3] = 1;
        batch.count++;
      }
    }
  }
  return batches[0].count + batches[1].count + batches[2].count;
}
