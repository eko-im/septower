// Funcoes puras do controle: montam mensagens e leem o estado que o servidor manda.
// O controle so envia comandos; nada aqui calcula estado de jogo.
import { isRoomCode, NAME_MAX, type ClientMsg, type ErrorCode, type RoomState, type SeatInfo, type SelfSnapshot } from '@septower/shared/net';
import type { Command } from '@septower/shared/protocol';
import type { CharacterId, EffectId } from '@septower/shared/view';
import { MAGIC } from './shared.js';

export const TOKEN_KEY = 'septower.seatToken';

/** Codigo digitado ou vindo da URL: maiusculas, sem espaco. */
export const normalizeRoom = (raw: string | null | undefined): string => (raw ?? '').trim().toUpperCase();

/** null quando o servidor recusaria (sala ou nome fora do contrato de net.ts). */
export function buildJoin(roomRaw: string, nameRaw: string): ClientMsg | null {
  const room = normalizeRoom(roomRaw);
  const name = nameRaw.trim();
  if (!isRoomCode(room) || name.length < 1 || name.length > NAME_MAX || /[\p{C}]/u.test(name)) return null;
  return { t: 'join', room, name };
}

export const buildResume = (seatToken: string): ClientMsg => ({ t: 'resume', seatToken });
export const buildPick = (character: CharacterId): ClientMsg => ({ t: 'pick', character });
export const buildReady = (on: boolean): ClientMsg => ({ t: 'ready', on });
export const buildCmd = (cmd: Command): ClientMsg => ({ t: 'cmd', cmd });
export const buildMagic = (side: 'light' | 'dark', target?: number): ClientMsg =>
  buildCmd(side === 'dark' ? { t: 'magic', side, target: target! } : { t: 'magic', side });

/** docs/0002 secao 4: Dorval so tem a metade dark. */
const NO_LIGHT: ReadonlySet<CharacterId> = new Set(['dorval']);

export interface MagicView {
  charge: number;
  /** Pousos contados para a proxima carga e quantos faltam no total. */
  progress: number;
  perCharge: number;
  /** Segundos de recarga restantes (pousos nao contam). */
  cooldownSeconds: number;
  shield: boolean;
  canLight: boolean;
  canDark: boolean;
}

/** Carga e botoes de magia, so a partir de `self`. O servidor decide se a magia vale. */
export function magicView(seat: SelfSnapshot, tickHz: number): MagicView {
  const { charge, progress, cooldownTicks, shield } = seat.magic;
  const alive = !seat.eliminated && !seat.finished;
  const ready = alive && charge >= 1;
  return {
    charge, progress, perCharge: MAGIC.piecesPerCharge, shield,
    cooldownSeconds: cooldownTicks > 0 ? Math.ceil(cooldownTicks / tickHz) : 0,
    canLight: ready && !(seat.character && NO_LIGHT.has(seat.character)),
    canDark: ready && seat.targets.length > 0,
  };
}

/**
 * Texto da carga no status: pronta, recarga ou pousos contados. Pouso fracionario (0,8 do Pedro, 0,75 do estorno) soma
 * com erro de ponto flutuante no sim (0,8 x 3 = 2,4000000000000004): aqui sai com 2 casas no maximo e virgula.
 */
export function chargeLabel(mv: MagicView): string {
  if (mv.charge >= 1) return 'magia pronta';
  if (mv.cooldownSeconds > 0) return `recarga ${mv.cooldownSeconds} s`;
  return `carga ${String(Number(mv.progress.toFixed(2))).replace('.', ',')}/${mv.perCharge}`;
}

export interface TargetOption {
  matchIndex: number;
  name: string;
  character: CharacterId | null;
}

/** Alvos para o seletor: so os de `self.targets`, com nome do lobby. */
export function targetOptions(room: RoomState | null, targets: readonly number[]): TargetOption[] {
  return targets.map((t) => {
    const s = room?.seats.find((x) => x.matchIndex === t);
    return { matchIndex: t, name: s?.name ?? `vaga ${t + 1}`, character: s?.character ?? null };
  });
}

export const mySeat = (room: RoomState | null, index: number | null): SeatInfo | null =>
  room && index !== null ? room.seats.find((s) => s.index === index) ?? null : null;

/** Personagens que outra vaga ja escolheu (o proprio fica livre para mim). */
export function takenCharacters(room: RoomState | null, myIndex: number | null): Set<CharacterId> {
  const out = new Set<CharacterId>();
  for (const s of room?.seats ?? []) if (s.index !== myIndex && s.character) out.add(s.character);
  return out;
}

export type Screen = 'join' | 'pick' | 'wait' | 'play' | 'results';

/** Qual tela mostrar, so a partir do que o servidor disse. */
export function screenFor(room: RoomState | null, myIndex: number | null): Screen {
  const seat = mySeat(room, myIndex);
  if (!room || !seat) return 'join';
  if (room.phase === 'lobby') return 'pick';
  if (room.phase === 'results') return 'results';
  return seat.matchIndex === null ? 'wait' : 'play';
}

export interface StatusView {
  queue: string[];
  holds: (string | null)[];
  /** null = sem limite. */
  lives: number | null;
  height: number;
  lost: number;
  effects: EffectId[];
  jsonTerminal: boolean;
  /** Tavio dark: a fila mostrada e falsa; o controle esconde as pecas. */
  fakePreview: boolean;
  lowContrast: boolean;
  finished: boolean;
  eliminated: boolean;
}

/** Copia do snapshot da propria vaga, so para desenhar. */
export function statusView(seat: SelfSnapshot): StatusView {
  const effects = seat.effects.map((e) => e.id);
  return {
    queue: [...seat.queue],
    holds: [...seat.holds],
    lives: seat.lives,
    height: seat.height,
    lost: seat.lostBlocks,
    effects,
    jsonTerminal: effects.includes('json-terminal'),
    fakePreview: effects.includes('fake-preview'),
    lowContrast: effects.includes('low-contrast'),
    finished: seat.finished,
    eliminated: seat.eliminated,
  };
}

export const ERROR_TEXT: Record<ErrorCode, string> = {
  bad_message: 'mensagem recusada',
  no_room: 'sala não existe',
  room_full: 'sala cheia',
  not_host: 'só a arena faz isso',
  wrong_phase: 'agora não dá',
  character_taken: 'personagem já escolhido',
  bad_token: 'vaga antiga expirou, entre de novo',
  not_seated: 'entre na sala primeiro',
  not_ready: 'escolha um personagem antes',
  no_seats: 'sem jogadores',
  server_full: 'servidor lotado, tente daqui a pouco',
  bad_target: 'alvo inválido, escolha outro',
};
