import { describe, expect, it } from 'vitest';
import { DEFAULT_ROOM_CONFIG, parseClientMsg, type ErrorCode, type RoomState, type SeatInfo, type SelfSnapshot } from '@septower/shared/net';
import { lockReasons, effectView } from '../src/effects.js';
import {
  buildCmd, buildJoin, buildPick, buildReady, buildResume, ERROR_TEXT, normalizeRoom, screenFor, statusView, takenCharacters,
} from '../src/messages.js';

const seat = (index: number, extra: Partial<SeatInfo> = {}): SeatInfo => ({
  index, name: `p${index}`, character: null, ready: false, connected: true, bot: false, matchIndex: null, ...extra,
});
const room = (extra: Partial<RoomState> = {}): RoomState => ({
  code: 'ABCD', phase: 'lobby', config: DEFAULT_ROOM_CONFIG, joinUrl: 'http://x/play/?room=ABCD', seats: [seat(0), seat(1)], ...extra,
});
const self = (extra: Partial<SelfSnapshot> = {}): SelfSnapshot => ({
  index: 0, character: 'suleiman', lives: null, lostBlocks: 0, height: 1.5, queue: ['I', 'O', 'T'], holds: [null],
  finished: false, eliminated: false, lockedTicks: 0, effects: [], ...extra,
});

describe('mensagens que o servidor aceita', () => {
  it('join normaliza a sala e recusa o que o servidor recusaria', () => {
    const m = buildJoin(' abcd ', ' Ana ');
    expect(m).toEqual({ t: 'join', room: 'ABCD', name: 'Ana' });
    expect(parseClientMsg(JSON.stringify(m))).toEqual(m);
    expect(buildJoin('ABIO', 'Ana')).toBeNull(); // I e O nao existem no codigo
    expect(buildJoin('ABCD', '   ')).toBeNull();
    expect(buildJoin('ABCD', 'x'.repeat(17))).toBeNull();
  });
  it('resume, pick, ready e cmd passam no parser do servidor', () => {
    for (const m of [buildResume('A'.repeat(24)), buildPick('samuel'), buildReady(true), buildCmd({ t: 'hard' })]) {
      expect(parseClientMsg(JSON.stringify(m))).toEqual(m);
    }
  });
  it('normalizeRoom aceita null (URL sem ?room)', () => {
    expect(normalizeRoom(null)).toBe('');
    expect(normalizeRoom('wxyz')).toBe('WXYZ');
  });
  it('todo ErrorCode tem texto (inclui server_full)', () => {
    const codes: ErrorCode[] = ['bad_message', 'no_room', 'room_full', 'not_host', 'wrong_phase', 'character_taken',
      'bad_token', 'not_seated', 'not_ready', 'no_seats', 'server_full'];
    for (const c of codes) expect(ERROR_TEXT[c], c).toBeTruthy();
  });
});

describe('leitura do estado', () => {
  it('telas por fase', () => {
    expect(screenFor(null, null)).toBe('join');
    expect(screenFor(room(), null)).toBe('join');
    expect(screenFor(room(), 0)).toBe('pick');
    expect(screenFor(room({ phase: 'playing' }), 0)).toBe('wait');
    expect(screenFor(room({ phase: 'playing', seats: [seat(0, { matchIndex: 0 })] }), 0)).toBe('play');
    expect(screenFor(room({ phase: 'results' }), 0)).toBe('results');
  });
  it('personagem de outra vaga fica tomado; o meu nao', () => {
    const r = room({ seats: [seat(0, { character: 'lauma' }), seat(1, { character: 'samuel' })] });
    expect([...takenCharacters(r, 0)]).toEqual(['samuel']);
  });
  it('statusView copia fila e holds e liga o terminal JSON do Samuel', () => {
    const v = statusView(self({ effects: [{ id: 'json-terminal', ticksLeft: -1 }] }));
    expect(v.queue).toEqual(['I', 'O', 'T']);
    expect(v.jsonTerminal).toBe(true);
    expect(statusView(self()).jsonTerminal).toBe(false);
  });
});

describe('travas e efeitos', () => {
  it('lockedTicks vira motivo; Emilson ve HTTP 429', () => {
    expect(lockReasons(self(), 120)).toEqual([]);
    expect(lockReasons(self({ lockedTicks: 144 }), 120)[0]!.text).toBe('travado 1.2 s');
    expect(lockReasons(self({ character: 'emilson', lockedTicks: 144 }), 120)[0]!.text).toBe('HTTP 429: travado 1.2 s');
  });
  it('flags que travam aparecem como motivo', () => {
    const r = lockReasons(self({ effects: [{ id: 'adr-review', ticksLeft: 100 }, { id: 'cors', ticksLeft: 9 }, { id: 'crisis', ticksLeft: 9 }] }), 120);
    expect(r.map((x) => x.text)).toEqual(['ADR em revisao: sem hard drop', 'CORS: metade dos inputs cai']);
  });
  it('id desconhecido aparece cru, nunca some', () => {
    expect(effectView('novo-efeito').text).toBe('novo-efeito');
    expect(effectView('stress:42').text).toBe('bloco instavel');
  });
});
