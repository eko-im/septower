// Funcoes puras do controle: montam mensagens e leem o estado que o servidor manda.
// O controle so envia comandos; nada aqui calcula estado de jogo.
import { isRoomCode, NAME_MAX, type ClientMsg, type ErrorCode, type RoomState, type SeatInfo, type SelfSnapshot } from '@septower/shared/net';
import type { Command } from '@septower/shared/protocol';
import type { CharacterId } from './shared.js';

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
  effects: string[];
  jsonTerminal: boolean;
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
    finished: seat.finished,
    eliminated: seat.eliminated,
  };
}

export const ERROR_TEXT: Record<ErrorCode, string> = {
  bad_message: 'mensagem recusada',
  no_room: 'sala nao existe',
  room_full: 'sala cheia',
  not_host: 'so a arena faz isso',
  wrong_phase: 'agora nao da',
  character_taken: 'personagem ja escolhido',
  bad_token: 'vaga antiga expirou, entre de novo',
  not_seated: 'entre na sala primeiro',
  not_ready: 'escolha um personagem antes',
  no_seats: 'sem jogadores',
  server_full: 'servidor lotado, tente daqui a pouco',
};
