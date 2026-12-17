// Mensagens cliente <-> servidor. Seguro no navegador: nada aqui carrega o Rapier.
import { MAX_SEATS } from './constants.js';
import { parseCommand } from './protocol.js';
import { ROSTER } from './roster.js';
import { DIFFICULTIES, EPISODES, MODES } from './rules.js';
export const DEFAULT_ROOM_CONFIG = { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 0 };
/** Intervalo entre episodios de uma serie (tela de resultados com placar). */
export const SERIES_BREAK_SECONDS = 8;
export const ROOM_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sem I e O: nao confundem com 1 e 0
export const ROOM_CODE_LENGTH = 4;
export const NAME_MAX = 16;
/** Tamanho maximo de uma mensagem (bytes). O servidor fecha o socket acima disto. */
export const MAX_MESSAGE_BYTES = 1024;
/** Snapshot a cada N ticks: 120 Hz / 4 = 30 Hz. */
export const SNAPSHOT_EVERY_TICKS = 4;
// ---- parsers (a fronteira: tudo que chega da rede passa aqui) ----
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const CHARACTER_IDS = new Set(ROSTER.map((c) => c.id));
const ROOM_RE = new RegExp(`^[${ROOM_CODE_LETTERS}]{${ROOM_CODE_LENGTH}}$`);
const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;
export const isRoomCode = (v) => typeof v === 'string' && ROOM_RE.test(v);
export function parseRoomConfig(raw) {
    if (!isObj(raw))
        return null;
    const { mode, difficulty, episode, theme, bots, series } = raw;
    if (typeof mode !== 'string' || !has(MODES, mode))
        return null;
    if (typeof difficulty !== 'string' || !has(DIFFICULTIES, difficulty))
        return null;
    if (typeof episode !== 'number' || !has(EPISODES, String(episode)))
        return null;
    if (theme !== 'arcane' && theme !== 'datacenter')
        return null;
    if (!Number.isInteger(bots) || bots < 0 || bots > MAX_SEATS)
        return null;
    if (series !== undefined && typeof series !== 'boolean')
        return null;
    const config = { mode: mode, difficulty: difficulty, episode: episode, theme, bots: bots };
    if (series === true)
        config.series = true;
    return config;
}
/** Nome: 1..16 caracteres visiveis, sem controle. */
function parseName(v) {
    if (typeof v !== 'string')
        return null;
    const s = v.trim();
    if (s.length < 1 || s.length > NAME_MAX || /[\p{C}]/u.test(s))
        return null;
    return s;
}
/** Aceita texto JSON ou objeto ja decodificado. Devolve null para qualquer coisa fora do contrato. */
export function parseClientMsg(raw) {
    let o = raw;
    if (typeof raw === 'string') {
        if (raw.length > MAX_MESSAGE_BYTES)
            return null;
        try {
            o = JSON.parse(raw);
        }
        catch {
            return null;
        }
    }
    if (!isObj(o))
        return null;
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
                ? { t: 'pick', character: o.character }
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
export function parseServerMsg(raw) {
    try {
        const o = JSON.parse(raw);
        return isObj(o) && typeof o.t === 'string' ? o : null;
    }
    catch {
        return null;
    }
}
