// Contrato de snapshot servidor -> clientes. So tipos: importar isto nao carrega o Rapier.
import type { Cell, PieceKind } from './pieces.js';
import type { CharacterId } from './roster.js';

/** Efeito ativo numa vaga (o desenho fica no cliente; o sim so liga a flag). */
export interface EffectFlag {
  id: string;
  ticksLeft: number;
}

/** Corpo por tick: so id + pose. A forma vai uma vez em BodyShape. */
export interface BodySnapshot {
  id: number;
  kind: PieceKind;
  /** Posicao LOCAL a vaga: x ja sem o originX do pedestal. */
  pos: { x: number; y: number; z: number };
  rot: { x: number; y: number; z: number; w: number };
}

/** Forma de um corpo. Reenviada quando muda (giro da peca ativa). */
export interface BodyShape {
  id: number;
  kind: PieceKind;
  cells: readonly Cell[];
}

export interface SeatSnapshot {
  index: number;
  character: CharacterId | null;
  /** null = vidas sem limite (RACE). JSON nao tem Infinity. */
  lives: number | null;
  lostBlocks: number;
  /** Topo da torre, m acima do pedestal. */
  height: number;
  queue: PieceKind[];
  holds: (PieceKind | null)[];
  finished: boolean;
  eliminated: boolean;
  lockedTicks: number;
  effects: EffectFlag[];
  /** Pousados + peca ativa. Corpo que sumiu da lista foi removido. */
  bodies: BodySnapshot[];
}

export interface MatchSnapshot {
  /** Tick do servidor (120 Hz); o cliente interpola entre os 2 ultimos. */
  tick: number;
  winner: number | null;
  seats: SeatSnapshot[];
}
