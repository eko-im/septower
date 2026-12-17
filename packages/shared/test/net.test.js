import { describe, expect, it, vi } from 'vitest';
// net.ts vai para o navegador: se algum import puxar o Rapier, esta fabrica falha o arquivo.
vi.mock('@dimforge/rapier3d-deterministic-compat', () => {
    throw new Error('Rapier carregado');
});
import { MAX_MESSAGE_BYTES, parseClientMsg, parseRoomConfig, parseServerMsg } from '../src/net.js';
const cfg = { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 2 };
describe('net: parse na fronteira', () => {
    it('@septower/shared/net nao carrega o Rapier', async () => {
        const net = await import('@septower/shared/net');
        expect(net.parseClientMsg({ t: 'create' })).toEqual({ t: 'create' });
    });
    it('aceita cada mensagem valida', () => {
        const ok = [
            { t: 'create' }, { t: 'start' }, { t: 'end' }, { t: 'again' }, { t: 'watch', room: 'ABCD' },
            { t: 'config', config: cfg },
            { t: 'join', room: 'WXYZ', name: 'Ana' },
            { t: 'resume', seatToken: 'a'.repeat(24) },
            { t: 'pick', character: 'brisa' },
            { t: 'ready', on: true },
            { t: 'cmd', cmd: { t: 'move', dx: 1, dz: 0 } },
        ];
        for (const m of ok)
            expect(parseClientMsg(m), JSON.stringify(m)).not.toBeNull();
        expect(parseClientMsg(JSON.stringify({ t: 'join', room: 'ABCD', name: '  Bia  ' }))).toEqual({ t: 'join', room: 'ABCD', name: 'Bia' });
    });
    it('devolve so os campos do contrato (campo extra nao passa)', () => {
        expect(parseClientMsg({ t: 'ready', on: false, admin: true })).toEqual({ t: 'ready', on: false });
        expect(parseClientMsg({ t: 'config', config: { ...cfg, x: 1 } })).toEqual({ t: 'config', config: cfg });
    });
    it('rejeita entrada ruim', () => {
        const bad = [
            null, 42, 'x', [], {}, { t: 'nope' }, { t: '__proto__' },
            '{bad json', JSON.stringify([1, 2]),
            { t: 'watch', room: 'abcd' }, { t: 'watch', room: 'ABCDE' }, { t: 'watch', room: 'ABCO' }, // O fora do alfabeto
            { t: 'join', room: 'ABCD', name: '' }, { t: 'join', room: 'ABCD', name: 'x'.repeat(17) },
            { t: 'join', room: 'ABCD', name: 'a\u0000b' }, { t: 'join', room: 'ABCD' },
            { t: 'resume', seatToken: 'curto' }, { t: 'resume', seatToken: 'a'.repeat(23) + '!' }, { t: 'resume', seatToken: 7 },
            { t: 'pick', character: 'ninguem' }, { t: 'pick', character: 'toString' },
            { t: 'ready', on: 'yes' },
            { t: 'cmd', cmd: { t: 'move', dx: 2, dz: 0 } }, { t: 'cmd' },
            { t: 'config', config: { ...cfg, mode: 'X' } }, { t: 'config', config: { ...cfg, mode: 'toString' } },
            { t: 'config', config: { ...cfg, episode: 5 } }, { t: 'config', config: { ...cfg, episode: '1' } },
            { t: 'config', config: { ...cfg, theme: 'dark' } }, { t: 'config', config: { ...cfg, bots: 8 } },
            { t: 'config', config: { ...cfg, bots: -1 } }, { t: 'config', config: { ...cfg, bots: 1.5 } },
        ];
        for (const m of bad)
            expect(parseClientMsg(m), JSON.stringify(m)).toBeNull();
    });
    it('texto acima do limite e recusado antes do JSON.parse', () => {
        const big = JSON.stringify({ t: 'join', room: 'ABCD', name: 'Ana', pad: 'x'.repeat(MAX_MESSAGE_BYTES) });
        expect(parseClientMsg(big)).toBeNull();
    });
    it('parseRoomConfig limites de bots: 0 e 7 entram', () => {
        expect(parseRoomConfig({ ...cfg, bots: 0 })?.bots).toBe(0);
        expect(parseRoomConfig({ ...cfg, bots: 7 })?.bots).toBe(7);
    });
    it('parseServerMsg: envelope', () => {
        expect(parseServerMsg('{"t":"error","code":"no_room"}')).toEqual({ t: 'error', code: 'no_room' });
        expect(parseServerMsg('nada')).toBeNull();
        expect(parseServerMsg('{"x":1}')).toBeNull();
    });
});
describe('net: serie no lobby (R10)', () => {
    it('sem `series` e o padrao de antes (1 episodio); true liga; false nao grava nada', () => {
        expect(parseRoomConfig(cfg)).toEqual(cfg);
        expect(parseRoomConfig(cfg)?.series).toBeUndefined();
        expect(parseRoomConfig({ ...cfg, series: true })).toEqual({ ...cfg, series: true });
        expect(parseRoomConfig({ ...cfg, series: false })).toEqual(cfg);
    });
    it('`series` que nao e boolean e recusado', () => {
        for (const series of ['1', 1, null, {}])
            expect(parseRoomConfig({ ...cfg, series }), JSON.stringify(series)).toBeNull();
    });
});
