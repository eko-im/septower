import { Rng } from './rng.js';

export type Cell = readonly [x: number, y: number, z: number];
export type PieceKind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'L' | 'J' | 'MEGA6' | 'NFR8';

/** Celulas inteiras (unidade = 1 cubo). Origem perto do centro da peca. */
export const PIECE_CELLS: Readonly<Record<PieceKind, readonly Cell[]>> = {
  I: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0]],
  O: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]],
  T: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [0, 1, 0]],
  S: [[-1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
  Z: [[-1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]],
  L: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [1, 1, 0]],
  J: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [-1, 1, 0]],
  /** "Aproveita que ja ta mexendo ai": dois tetraminos soldados (deficiencia do Nelcael). */
  MEGA6: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0], [-1, 1, 0], [2, 1, 0]],
  /** "NFR" (Frederico, supremo dark): cubo 2x2x2. */
  NFR8: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]],
};

export const STANDARD_KINDS: readonly PieceKind[] = ['I', 'O', 'T', 'S', 'Z', 'L', 'J'];

export type Axis = 'x' | 'y' | 'z';

/** Rotacao inteira de 90 graus. dir = 1 (anti-horario) ou -1. */
export function rotateCells(cells: readonly Cell[], axis: Axis, dir: 1 | -1): Cell[] {
  return cells.map(([x, y, z]) => {
    if (axis === 'z') return dir === 1 ? [-y, x, z] : [y, -x, z];
    if (axis === 'x') return dir === 1 ? [x, -z, y] : [x, z, -y];
    return dir === 1 ? [z, y, -x] : [-z, y, x];
  });
}

/** Saco de 7 (justo): todas as vagas recebem a mesma sequencia para a mesma seed. */
export class PieceBag {
  private bag: PieceKind[] = [];
  constructor(private readonly rng: Rng) {}
  next(): PieceKind {
    if (this.bag.length === 0) {
      const b = [...STANDARD_KINDS];
      for (let i = b.length - 1; i > 0; i--) {
        const j = this.rng.int(i + 1);
        const t = b[i]!;
        b[i] = b[j]!;
        b[j] = t;
      }
      this.bag = b;
    }
    return this.bag.shift()!;
  }
}
