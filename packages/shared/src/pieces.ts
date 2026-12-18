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
  /** "Aproveita que ja ta mexendo ai": dois tetraminos soldados (deficiencia do Otto). */
  MEGA6: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0], [-1, 1, 0], [2, 1, 0]],
  /** "NFR" (Hugo, supremo dark): cubo 2x2x2. */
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

/** Celulas ligadas pelas faces: uma peca so, sem pedaco solto (Raul: o desconto nao parte a peca). */
export function cellsConnected(cells: readonly Cell[]): boolean {
  if (cells.length === 0) return true;
  const left = new Set(cells.map(String));
  const stack = [cells[0]!];
  left.delete(String(cells[0]));
  while (stack.length > 0) {
    const [x, y, z] = stack.pop()!;
    for (const n of [[x + 1, y, z], [x - 1, y, z], [x, y + 1, z], [x, y - 1, z], [x, y, z + 1], [x, y, z - 1]] as Cell[]) {
      if (left.delete(String(n))) stack.push(n);
    }
  }
  return left.size === 0;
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

/** Caixa de colisao: centro e meia aresta, em celulas (1 celula = 1 m). */
export interface CellBox {
  center: Cell;
  half: Cell;
}

/**
 * Junta as celulas de uma peca em poucas caixas (gulosa: x, depois y, depois z). A uniao das
 * caixas e exatamente a uniao dos cubos: mesma massa, inercia e superficie. Menos colisores =
 * menos pares de contato no Rapier, o custo dominante do STAFF com 7 torres de pe.
 * I, O e NFR8 viram 1 caixa; T, S, Z, L e J viram 2.
 */
export function cellBoxes(cells: readonly Cell[]): CellBox[] {
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const left = new Set(cells.map(([x, y, z]) => key(x, y, z)));
  const order = [...cells].sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  const out: CellBox[] = [];
  const full = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!left.has(key(x, y, z))) return false;
    }
    return true;
  };
  for (const [x0, y0, z0] of order) {
    if (!left.has(key(x0, y0, z0))) continue;
    let x1 = x0;
    while (full(x1 + 1, x1 + 1, y0, y0, z0, z0)) x1++;
    let y1 = y0;
    while (full(x0, x1, y1 + 1, y1 + 1, z0, z0)) y1++;
    let z1 = z0;
    while (full(x0, x1, y0, y1, z1 + 1, z1 + 1)) z1++;
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) left.delete(key(x, y, z));
    out.push({ center: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], half: [(x1 - x0 + 1) / 2, (y1 - y0 + 1) / 2, (z1 - z0 + 1) / 2] });
  }
  return out;
}
