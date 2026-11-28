// Eventos de jogo derivados da diferenca entre snapshots (pura, sem Babylon).
// shortcut: o snapshot de hoje nao tem `events`; quando o PR de tipos trouxer MatchSnapshot.events,
// land/lost/win passam a vir de la e cast/hit/charge entram (hoje nao ha dado para eles).
import type { BodySnapshot, MatchSnapshot } from '@septower/shared/view';

export type ArenaEvent =
  | { type: 'land'; seat: number; x: number; y: number; z: number; hard: boolean }
  | { type: 'lost'; seat: number }
  | { type: 'win'; seat: number };

/** Queda mais rapida que isto (m/s) no snapshot antes do pouso = hard drop (soft drop chega a ~8). */
export const HARD_DROP_SPEED = 12;
const SNAP_SECONDS = 4 / 120;

/**
 * O corpo ativo e o ultimo da lista da vaga (`sim.ts` bodiesOf: pousados + ativo).
 * Pouso = o ativo de antes continua na vaga e deixou de ser o ultimo.
 */
export function deriveEvents(
  prev: MatchSnapshot | null,
  next: MatchSnapshot,
  prev2ById: ReadonlyMap<number, BodySnapshot>,
  out: ArenaEvent[],
): ArenaEvent[] {
  out.length = 0;
  if (!prev) return out;
  for (const seat of next.seats) {
    const before = prev.seats[seat.index];
    if (!before) continue;
    if (seat.lostBlocks > before.lostBlocks) out.push({ type: 'lost', seat: seat.index });
    const was = before.bodies[before.bodies.length - 1];
    const now = seat.bodies[seat.bodies.length - 1];
    if (!was || !now || now.id === was.id) continue;
    const landed = seat.bodies.find((b) => b.id === was.id);
    if (!landed) continue;
    const old = prev2ById.get(was.id);
    const speed = old ? (old.pos.y - was.pos.y) / SNAP_SECONDS : 0;
    out.push({ type: 'land', seat: seat.index, x: landed.pos.x, y: landed.pos.y, z: landed.pos.z, hard: speed > HARD_DROP_SPEED });
  }
  if (next.winner !== null && prev.winner === null) out.push({ type: 'win', seat: next.winner });
  return out;
}

/**
 * Contagem "3, 2, 1" na chegada da Corrida (rules.ts: 3 s estaveis). O snapshot nao manda o tempo de
 * espera do sim, entao a arena conta do instante em que a torre passou da meta; zera se cair abaixo.
 * Devolve o numero a mostrar (3..1) ou null.
 */
export function finishCountdown(sinceMs: number | null, nowMs: number, holdSeconds: number): number | null {
  if (sinceMs === null || holdSeconds <= 0) return null;
  const left = holdSeconds - (nowMs - sinceMs) / 1000;
  return left > 0 ? Math.ceil(left) : null;
}
