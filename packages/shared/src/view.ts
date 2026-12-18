// Contrato de snapshot servidor -> clientes. So tipos: importar isto nao carrega o Rapier.
import type { Cell, PieceKind } from './pieces.js';
import type { CharacterId } from './roster.js';

// Arena e celular so podem importar ./view, ./protocol e ./net (o "." carrega o Rapier).
export type { Cell, PieceKind, CharacterId };

/**
 * Ids base de efeito (docs/0002). O cliente faz `switch` exaustivo em `EffectBase`: id novo
 * sem desenho quebra o `tsc`. `stress` vem como `stress:<idDoCorpo>`.
 */
export const EFFECT_IDS = [
  // round 2 (passivos e deficiencias)
  'json-terminal', 'crisis', 'pixel-tremor', 'adr-review', 'stress',
  // round 3 (supremos e magia recebida)
  'rotation-lock', 'fake-preview', 'low-contrast', 'z-index', 'bridge', 'cors', 'laser',
  'status-modal', 'context-switch', 'quality-gate', 'jelly',
] as const;
export type EffectBase = (typeof EFFECT_IDS)[number];
export type EffectId = Exclude<EffectBase, 'stress'> | `stress:${number}`;

/** `stress:12` -> `stress`; o resto e o proprio id. */
export const effectBase = (id: EffectId): EffectBase =>
  (id.startsWith('stress:') ? 'stress' : id) as EffectBase;

/** Efeito ativo numa vaga (o desenho fica no cliente; o sim so liga a flag). */
export interface EffectFlag {
  id: EffectId;
  /** -1 = permanente. */
  ticksLeft: number;
}

/**
 * Evento desde o ultimo snapshot (o sim acumula, `snapshot()` esvazia).
 * cast = magia lancada; hit = magia dark acertou `to`; blocked = escudo de `to` anulou;
 * land = peca pousou; lost = bloco perdido; charge = carga cheia.
 */
export type GameEventType = 'cast' | 'hit' | 'blocked' | 'land' | 'lost' | 'charge';
export interface GameEvent {
  tick: number;
  type: GameEventType;
  /** Vaga que causou (quem lancou, quem pousou, quem perdeu). */
  from: number;
  to?: number;
  side?: 'light' | 'dark';
  character?: CharacterId;
  /** Magia (cast light ou hit) que nao mudou nada: sem peca, sem hold, torre vazia ou nao coube. A arena mostra "sem efeito". */
  noEffect?: true;
  /** land: a peca pousou em hard drop (sim.ts seat.hard no pouso). A arena le daqui: o soft rapido passa de 12 m/s. */
  hard?: true;
}

/** Corpo por tick: so id + pose. A forma vai uma vez em BodyShape. */
export interface BodySnapshot {
  id: number;
  kind: PieceKind;
  /** Posicao LOCAL a vaga: x ja sem o originX do pedestal. */
  pos: { x: number; y: number; z: number };
  rot: { x: number; y: number; z: number; w: number };
  /** true no snapshot em que o corpo foi teleportado (ROLLBACK, alinhar, CLS): nao interpolar. */
  snap?: true;
}

/** Forma de um corpo. Reenviada quando muda (giro da peca ativa). */
export interface BodyShape {
  id: number;
  kind: PieceKind;
  cells: readonly Cell[];
}

/** Encaixe sugerido ao receber a peca, relativo ao pedestal da vaga (nao acompanha a torre). */
export interface PlacementHint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Celulas da peca ja giradas para a orientacao sugerida. */
  readonly cells: readonly Cell[];
}

export interface SeatSnapshot {
  index: number;
  character: CharacterId | null;
  /** null = vidas sem limite (RACE). JSON nao tem Infinity. */
  lives: number | null;
  lostBlocks: number;
  /** Pecas nascidas (sim.ts piecesSpawned). O Hold e as trocas de magia (Lia light, Rita dark) nao contam: o corpo novo da troca nao e peca nova. */
  piecesSpawned: number;
  /** Topo da torre, m acima do pedestal. */
  height: number;
  queue: PieceKind[];
  holds: (PieceKind | null)[];
  finished: boolean;
  eliminated: boolean;
  lockedTicks: number;
  effects: EffectFlag[];
  /** Magia (docs/0002 secao 3). `progress` = pousos contados para a proxima carga (0..MAGIC.piecesPerCharge-1). */
  magic: { charge: number; progress: number; cooldownTicks: number; shield: boolean };
  /** Somente o Copiloto do Tavio, com peca ativa e encaixe possivel. */
  placementHint?: PlacementHint;
  /** Pousados + peca ativa. Corpo que sumiu da lista foi removido. */
  bodies: BodySnapshot[];
}

export interface MatchSnapshot {
  /** Tick do servidor (120 Hz); o cliente interpola entre os 2 ultimos. */
  tick: number;
  winner: number | null;
  seats: SeatSnapshot[];
  events: GameEvent[];
}
