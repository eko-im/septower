// Mensagens cliente <-> servidor. Seguro no navegador: nada aqui carrega o Rapier.
import { MAX_SEATS } from './constants.js';
import { parseCommand, type Command } from './protocol.js';
import { ROSTER, type CharacterId } from './roster.js';
import { DIFFICULTIES, EPISODES, MODES, type DifficultyId, type EpisodeId, type ModeId, type ThemeId } from './rules.js';
import type { BodyShape, MatchSnapshot, SeatSnapshot } from './view.js';

/** Fases da sala: lobby -> playing -> results -> lobby (jogar de novo). */
export type Phase = 'lobby' | 'playing' | 'results';

export interface RoomConfig {
  mode: ModeId;
  difficulty: DifficultyId;
  episode: EpisodeId;
  theme: ThemeId;
  /** Vagas vazias que viram bot no start (0..7). */
  bots: number;
  /**
   * Serie (R10): os episodios 1..4 seguem um apos o outro na mesma sala, com placar somado e
   * SERIES_BREAK_SECONDS entre eles. Ausente/false = como antes: 1 episodio e "again" volta ao lobby.
   */
  series?: boolean;
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 0 };

/** Intervalo entre episodios de uma serie (tela de resultados com placar). */
export const SERIES_BREAK_SECONDS = 8;

export const ROOM_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sem I e O: nao confundem com 1 e 0
export const ROOM_CODE_LENGTH = 4;
export const NAME_MAX = 16;
/** Tamanho maximo de uma mensagem (bytes). O servidor fecha o socket acima disto. */
export const MAX_MESSAGE_BYTES = 1024;
/** Snapshot a cada N ticks: 120 Hz / 4 = 30 Hz. */
export const SNAPSHOT_EVERY_TICKS = 4;

// ---- cliente -> servidor ----

/** Mensagens da arena (anfitria e espectadoras). */
export type ArenaMsg =
  | { t: 'create' }
  | { t: 'watch'; room: string }
  | { t: 'config'; config: RoomConfig }
  | { t: 'start' }
  /** Anfitria encerra a partida em curso: vence a torre mais alta (auditoria 2 Q1). */
  | { t: 'end' }
  | { t: 'again' };

/** Mensagens do controle (celular). */
export type ControllerMsg =
  | { t: 'join'; room: string; name: string }
  | { t: 'resume'; seatToken: string }
  | { t: 'pick'; character: CharacterId }
  | { t: 'ready'; on: boolean }
  | { t: 'cmd'; cmd: Command };

export type ClientMsg = ArenaMsg | ControllerMsg;

// ---- servidor -> cliente ----

export interface SeatInfo {
  /** Vaga do lobby (0..6). */
  index: number;
  name: string;
  character: CharacterId | null;
  ready: boolean;
  connected: boolean;
  bot: boolean;
  /** Indice no MatchSnapshot.seats durante a partida; null no lobby. */
  matchIndex: number | null;
}

/** Placar somado de uma vaga na serie. */
export interface SeriesTotal {
  matchIndex: number;
  wins: number;
  /** Soma das alturas finais (m). */
  height: number;
  lostBlocks: number;
}

export interface SeriesState {
  /** Episodio em jogo (ou o que acabou de acabar, em `results`). */
  episode: EpisodeId;
  /** Posicao na serie, 1..of. */
  index: number;
  of: number;
  /** Ordenado: mais vitorias, depois mais altura somada, depois menos blocos perdidos. */
  totals: SeriesTotal[];
  /** Em `results` antes do ultimo: s ate o proximo episodio comecar sozinho. Senao null. */
  nextInSeconds: number | null;
  /** O ultimo episodio acabou: placar final. */
  done: boolean;
}

export interface RoomState {
  code: string;
  phase: Phase;
  config: RoomConfig;
  /** URL que o celular abre (vai no QR). */
  joinUrl: string;
  seats: SeatInfo[];
  /** So com `config.series` depois do start; null fora de serie. */
  series?: SeriesState | null;
}

/** O que o celular recebe: so a propria vaga, sem corpos (review #25), e os alvos validos de magia dark agora. */
export type SelfSnapshot = Omit<SeatSnapshot, 'bodies'> & { targets: number[] };

export interface ResultRow {
  matchIndex: number;
  name: string;
  character: CharacterId | null;
  bot: boolean;
  height: number;
  lostBlocks: number;
  finished: boolean;
  eliminated: boolean;
  /** Supremos lancados e magias dark recebidas (escudo nao conta). */
  magicCast: number;
  magicTaken: number;
}

export type ErrorCode =
  | 'bad_message' | 'no_room' | 'room_full' | 'not_host' | 'wrong_phase'
  | 'character_taken' | 'bad_token' | 'not_seated' | 'not_ready' | 'no_seats' | 'server_full'
  /** Magia dark num alvo que nao esta em `self.targets`. */
  | 'bad_target';

export type ServerMsg =
  | { t: 'room'; state: RoomState }
  | { t: 'role'; role: 'host' | 'spectator' }
  | { t: 'seat'; index: number; seatToken: string }
  | { t: 'shapes'; shapes: BodyShape[] }
  | { t: 'snapshot'; snap: MatchSnapshot }
  | { t: 'self'; tick: number; winner: number | null; seat: SelfSnapshot }
  | { t: 'results'; winner: number | null; rows: ResultRow[] }
  | { t: 'error'; code: ErrorCode };

// ---- parsers (a fronteira: tudo que chega da rede passa aqui) ----

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = <K extends string>(o: Record<string, unknown>, k: K): boolean => Object.prototype.hasOwnProperty.call(o, k);
const CHARACTER_IDS: ReadonlySet<string> = new Set(ROSTER.map((c) => c.id));
const ROOM_RE = new RegExp(`^[${ROOM_CODE_LETTERS}]{${ROOM_CODE_LENGTH}}$`);
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export const isRoomCode = (v: unknown): v is string => typeof v === 'string' && ROOM_RE.test(v);

export function parseRoomConfig(raw: unknown): RoomConfig | null {
  if (!isObj(raw)) return null;
  const { mode, difficulty, episode, theme, bots, series } = raw;
  if (typeof mode !== 'string' || !has(MODES, mode)) return null;
  if (typeof difficulty !== 'string' || !has(DIFFICULTIES, difficulty)) return null;
  if (typeof episode !== 'number' || !has(EPISODES, String(episode))) return null;
  if (theme !== 'arcane' && theme !== 'datacenter') return null;
  if (!Number.isInteger(bots) || (bots as number) < 0 || (bots as number) > MAX_SEATS) return null;
  if (series !== undefined && typeof series !== 'boolean') return null;
  const config: RoomConfig = { mode: mode as ModeId, difficulty: difficulty as DifficultyId, episode: episode as EpisodeId, theme, bots: bots as number };
  if (series === true) config.series = true;
  return config;
}

/** Nome: 1..16 caracteres visiveis, sem controle. */
function parseName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (s.length < 1 || s.length > NAME_MAX || /[\p{C}]/u.test(s)) return null;
  return s;
}

/** Aceita texto JSON ou objeto ja decodificado. Devolve null para qualquer coisa fora do contrato. */
export function parseClientMsg(raw: unknown): ClientMsg | null {
  let o: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length > MAX_MESSAGE_BYTES) return null;
    try { o = JSON.parse(raw); } catch { return null; }
  }
  if (!isObj(o)) return null;
  switch (o.t) {
    case 'create': return { t: 'create' };
    case 'start': return { t: 'start' };
    case 'again': return { t: 'again' };
    case 'end': return { t: 'end' };
    case 'watch': return isRoomCode(o.room) ? { t: 'watch', room: o.room } : null;
    case 'config': {
      const config = parseRoomConfig(o.config);
      return config ? { t: 'config', config } : null;
    }
    case 'join': {
      const name = parseName(o.name);
      return isRoomCode(o.room) && name ? { t: 'join', room: o.room, name } : null;
    }
    case 'resume':
      return typeof o.seatToken === 'string' && TOKEN_RE.test(o.seatToken) ? { t: 'resume', seatToken: o.seatToken } : null;
    case 'pick':
      return typeof o.character === 'string' && CHARACTER_IDS.has(o.character)
        ? { t: 'pick', character: o.character as CharacterId }
        : null;
    case 'ready': return typeof o.on === 'boolean' ? { t: 'ready', on: o.on } : null;
    case 'cmd': {
      const cmd = parseCommand(o.cmd);
      return cmd ? { t: 'cmd', cmd } : null;
    }
    default: return null;
  }
}

/** Lado do cliente: o servidor e confiavel, entao basta checar o envelope. */
export function parseServerMsg(raw: string): ServerMsg | null {
  try {
    const o: unknown = JSON.parse(raw);
    return isObj(o) && typeof o.t === 'string' ? (o as ServerMsg) : null;
  } catch {
    return null;
  }
}
