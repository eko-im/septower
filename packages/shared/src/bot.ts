import { PHYSICS } from './constants.js';
import { rotateCells, type Axis, type Cell } from './pieces.js';
import type { Command } from './protocol.js';
import type { Match, SeatState } from './sim.js';
import type { PlacementHint } from './view.js';

/**
 * Bot de encaixe (r3 race fix): escolhe giro e coluna como um jogador que mira, em vez de
 * soltar tudo no centro com giro aleatorio. Le so o que o jogador ve (corpos pousados e a
 * peca ativa) e manda os mesmos comandos de um celular, 1 por vez, respeitando a recarga.
 * Deterministico: nenhuma fonte de acaso.
 */

const key = (cells: readonly Cell[]) => cells.map((c) => c.join(',')).sort().join(';');

/** Giros alcancaveis a partir de `cells`, com o caminho mais curto (BFS). */
function orientations(cells: readonly Cell[], axes: readonly Axis[]): { cells: Cell[]; path: Command[] }[] {
  const out = [{ cells: [...cells], path: [] as Command[] }];
  const seen = new Set([key(cells)]);
  for (let i = 0; i < out.length; i++) {
    const cur = out[i]!;
    for (const axis of axes) {
      for (const dir of [1, -1] as const) {
        const next = rotateCells(cur.cells, axis, dir);
        const k = key(next);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push({ cells: next, path: [...cur.path, { t: 'rotate', axis, dir }] });
      }
    }
  }
  return out;
}

/** Colunas do pedestal: centros das celulas em x (e z no 3D), relativos a origem da vaga. */
function columns(match: Match): { xs: number[]; zs: number[] } {
  const hw = PHYSICS.pedestalHalfWidth;
  const hd = match.difficulty.lockZ ? PHYSICS.pedestalHalfDepth25D : PHYSICS.pedestalHalfDepth3D;
  const centers = (h: number) => Array.from({ length: Math.round(2 * h) }, (_, i) => -h + 0.5 + i);
  return { xs: centers(hw), zs: centers(hd) };
}

/** Topo (m) de cada coluna, medido nas celulas dos corpos pousados. */
function heightMap(match: Match, seat: SeatState, xs: number[], zs: number[]): number[][] {
  const top = xs.map(() => zs.map(() => 0));
  for (const b of seat.landed) {
    for (const t of match.cellCenters(b)) {
      const ix = Math.round(t.x - seat.originX - xs[0]!);
      const iz = Math.round(t.z - zs[0]!);
      if (ix < 0 || ix >= xs.length || iz < 0 || iz >= zs.length) continue;
      top[ix]![iz] = Math.max(top[ix]![iz]!, t.y + 0.5);
    }
  }
  return top;
}

export interface Placement extends PlacementHint {
  path: Command[];
  score: number;
}

/**
 * Melhor encaixe para a peca ativa (ou para `cells`, Mara): menos buracos, topo mais plano e mais baixo.
 * `axes`: giros permitidos; [] = so o giro atual (giro travado pela Daily Surpresa da Brisa).
 */
export function bestPlacement(
  match: Match, seat: SeatState, cells: readonly Cell[] | undefined = seat.active?.cells, axes: readonly Axis[] = match.difficulty.rotationAxes,
): Placement | null {
  if (!cells) return null;
  const { xs, zs } = columns(match);
  const top = heightMap(match, seat, xs, zs);
  let best: Placement | null = null;
  for (const o of orientations(cells, axes)) {
    const minX = Math.min(...o.cells.map((c) => c[0]));
    const maxX = Math.max(...o.cells.map((c) => c[0]));
    const minZ = Math.min(...o.cells.map((c) => c[2]));
    const maxZ = Math.max(...o.cells.map((c) => c[2]));
    for (let ox = xs[0]! - minX; ox + maxX <= xs.at(-1)! + 1e-9; ox++) {
      for (let oz = zs[0]! - minZ; oz + maxZ <= zs.at(-1)! + 1e-9; oz++) {
        const col = (c: Cell) => [Math.round(ox + c[0] - xs[0]!), Math.round(oz + c[2] - zs[0]!)] as const;
        // Repouso: a celula mais baixa de cada coluna encosta no topo dela.
        let y = -Infinity;
        for (const c of o.cells) {
          const [ix, iz] = col(c);
          y = Math.max(y, top[ix]![iz]! - c[1] + 0.5);
        }
        const h = top.map((r) => [...r]);
        let holes = 0;
        let unsupported = 0;
        const lowest = new Map<string, number>();
        for (const c of o.cells) {
          const [ix, iz] = col(c);
          const k = `${ix},${iz}`;
          lowest.set(k, Math.min(lowest.get(k) ?? Infinity, y + c[1] - 0.5));
          h[ix]![iz] = Math.max(h[ix]![iz]!, y + c[1] + 0.5);
        }
        for (const [k, bottom] of lowest) {
          const [ix, iz] = k.split(',').map(Number) as [number, number];
          const gap = bottom - top[ix]![iz]!;
          if (gap > 0.25) { holes += gap; unsupported++; }
        }
        let bump = 0;
        let max = 0;
        let sum = 0;
        for (let i = 0; i < xs.length; i++) {
          for (let j = 0; j < zs.length; j++) {
            max = Math.max(max, h[i]![j]!);
            sum += h[i]![j]!;
            if (i + 1 < xs.length) bump += Math.abs(h[i]![j]! - h[i + 1]![j]!);
            if (j + 1 < zs.length) bump += Math.abs(h[i]![j]! - h[i]![j + 1]!);
          }
        }
        const score = 4 * holes + 2 * unsupported + bump + 0.5 * max + 0.1 * sum + 0.01 * o.path.length;
        if (!best || score < best.score - 1e-9) best = { cells: o.cells, x: ox, y, z: oz, path: o.path, score };
      }
    }
  }
  return best;
}

/** Comandos por peca antes de desistir do alvo. */
const MAX_STEPS = 24;

export interface PlacerBot {
  matchIndex: number;
  /** Ticks minimos entre uma peca nascer e o hard drop (ritmo do bot). */
  paceTicks: number;
  /** A instancia muda tambem no Hold, que nao incrementa piecesSpawned. */
  piece?: SeatState['active'];
  bornTick?: number;
  sent?: number;
  plan?: PlacementHint | null;
  /** Celulas da peca quando o plano saiu: a Venda Casada e o Desconto do Raul mudam a forma sem trocar a peca. */
  planCells?: number;
}

/**
 * Proximo comando do bot neste tick, ou null. 1 comando por tick e so com a recarga zerada,
 * como um celular: girar ate o giro alvo, andar ate a coluna, hard drop.
 */
export function placerCommand(match: Match, bot: PlacerBot): Command | null {
  const seat = match.seats[bot.matchIndex]!;
  const p = seat.active;
  if (!p || seat.finished || seat.eliminated || seat.hard) return null;
  if (bot.piece !== p || bot.planCells !== p.cells.length) {
    // Peca nova, ou a mesma com outra forma (Raul): plano novo. O ritmo (bornTick) segue o da peca.
    if (bot.piece !== p) bot.bornTick = match.tick;
    bot.piece = p;
    bot.planCells = p.cells.length;
    bot.sent = 0;
    bot.plan = p.placementHint === undefined ? bestPlacement(match, seat) : p.placementHint;
  }
  if (seat.cooldown > 0 || seat.lockedTicks > 0) return null;
  // Giro ou passo recusado (parede, efeito de magia): desiste do alvo e solta onde esta.
  const plan = bot.sent! < MAX_STEPS ? bot.plan : null;
  bot.sent!++;
  if (plan && key(p.cells) !== key(plan.cells)) {
    const step = orientations(p.cells, match.difficulty.rotationAxes).find((o) => key(o.cells) === key(plan.cells));
    if (step?.path[0]) return step.path[0];
  }
  const t = p.body.translation();
  const steps = (d: number) => Math.round(d / PHYSICS.gridStep);
  const dx = plan ? steps(seat.originX + plan.x - t.x) : 0;
  const dz = plan && !match.difficulty.lockZ ? steps(plan.z - t.z) : 0;
  if (dx !== 0 || dz !== 0) return { t: 'move', dx: Math.sign(dx) as -1 | 1 | 0, dz: Math.sign(dz) as -1 | 1 | 0 };
  if (match.tick - bot.bornTick! < bot.paceTicks) return null;
  // Na meta: espera a contagem fechar em vez de arriscar a torre.
  if (match.towerHeight(seat) >= match.mode.goalHeight) return null;
  return { t: 'hard' };
}
