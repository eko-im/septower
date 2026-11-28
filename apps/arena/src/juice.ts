// Eventos do snapshot -> resposta visual e sonora (pura: o "sink" e quem desenha/toca).
import type { BodySnapshot, CharacterId, GameEvent, GameEventType, MatchSnapshot } from '@septower/shared/view';
import type { SoundId } from './audio.js';

/** O que a arena sabe fazer em resposta a um evento. Teste usa um espiao com a mesma forma. */
export interface JuiceSink {
  sound(id: SoundId): void;
  /** Poeira no topo da torre; `hard` = hard drop (tremor de camera). */
  burst(seat: number, hard: boolean): void;
  /** Raio de `from` ate `to` (light: to = from, raio sobe da propria torre). */
  beam(from: number, to: number, character: CharacterId | null): void;
  /** Destaque na vaga: lost = vermelho; hit = cor de quem lancou com o nome. */
  flash(seat: number, kind: 'lost' | 'hit' | 'blocked', by: CharacterId | null): void;
}

/** Queda mais rapida que isto (m/s) no snapshot antes do pouso = hard drop (soft drop chega a ~8). */
export const HARD_DROP_SPEED = 12;
const SNAP_SECONDS = 4 / 120;

/**
 * Hard drop nao vem como evento: mede a queda do ultimo corpo da vaga entre os 2 snapshots anteriores.
 * O corpo ativo e o ultimo da lista (`sim.ts` bodiesOf: pousados + ativo).
 */
export function wasHardDrop(seat: number, prev: MatchSnapshot | null, prev2ById: ReadonlyMap<number, BodySnapshot>): boolean {
  const bodies = prev?.seats[seat]?.bodies;
  const was = bodies?.[bodies.length - 1];
  const old = was ? prev2ById.get(was.id) : undefined;
  return !!was && !!old && (old.pos.y - was.pos.y) / SNAP_SECONDS > HARD_DROP_SPEED;
}

/** Um evento vira 1+ chamadas no sink. Switch exaustivo: tipo novo de evento quebra o tsc. */
export function react(e: GameEvent, sink: JuiceSink, hard: (seat: number) => boolean): void {
  const who = e.character ?? null;
  const type: GameEventType = e.type;
  switch (type) {
    case 'land': sink.sound('land'); sink.burst(e.from, hard(e.from)); return;
    case 'lost': sink.sound('lost'); sink.flash(e.from, 'lost', null); return;
    case 'charge': sink.sound('charge'); return;
    case 'cast': sink.sound('cast'); sink.beam(e.from, e.to ?? e.from, who); return;
    case 'hit': if (e.to !== undefined) { sink.sound('hit'); sink.flash(e.to, 'hit', who); } return;
    case 'blocked': if (e.to !== undefined) { sink.sound('blocked'); sink.flash(e.to, 'blocked', who); } return;
    default: {
      const never: never = type;
      return never;
    }
  }
}

interface Pulse { duration: number; until?: number }
interface SeatFeedback {
  loss?: Pulse;
  magic?: Pulse & { kind: 'hit' | 'blocked'; by: CharacterId | null };
}

/** A duração começa quando a vaga aparece no HUD, e não quando o socket recebeu o evento. */
export class HudFeedback {
  private readonly seats = new Map<number, SeatFeedback>();

  push(seat: number, kind: 'lost' | 'hit' | 'blocked', by: CharacterId | null, duration: number): void {
    let slot = this.seats.get(seat);
    if (!slot) { slot = {}; this.seats.set(seat, slot); }
    if (kind === 'lost') slot.loss = { duration };
    else slot.magic = { duration, kind, by };
  }

  paint(seat: number, now: number): SeatFeedback | undefined {
    const slot = this.seats.get(seat);
    if (!slot) return undefined;
    if (slot.loss && (slot.loss.until ??= now + slot.loss.duration) <= now) delete slot.loss;
    if (slot.magic && (slot.magic.until ??= now + slot.magic.duration) <= now) delete slot.magic;
    if (slot.loss || slot.magic) return slot;
    this.seats.delete(seat);
    return undefined;
  }

  clear(): void { this.seats.clear(); }
}

/** Vitoria nao e evento: e a troca de `winner` de null para um indice. */
export function wonNow(prev: MatchSnapshot | null, next: MatchSnapshot): number | null {
  return next.winner !== null && (prev?.winner ?? null) === null ? next.winner : null;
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
