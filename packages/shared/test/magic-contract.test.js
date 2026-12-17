// Round 3, contrato primeiro (review r3 #1-#4, #6-#9): tipos de magia e fixture para arena/controle.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { EFFECT_IDS, effectBase } from '../src/view.js';
import { Match, initPhysics, parseCommand, PIECE_CELLS, MAGIC, MODES } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const fixture = JSON.parse(readFileSync(join(import.meta.dirname, '../fixtures/snapshot-7.json'), 'utf8'));
const cfg = (n) => ({
    seed: 42, seats: Array.from({ length: n }, () => ({ character: null })), mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter',
});
describe('protocolo: comando magic', () => {
    it('dark exige alvo inteiro 0..6; light ignora alvo', () => {
        for (const target of [0, 6])
            expect(parseCommand({ t: 'magic', side: 'dark', target })).toEqual({ t: 'magic', side: 'dark', target });
        for (const target of [7, -1, 1.5, '3', null, undefined])
            expect(parseCommand({ t: 'magic', side: 'dark', target })).toBeNull();
        expect(parseCommand({ t: 'magic', side: 'light' })).toEqual({ t: 'magic', side: 'light' });
        expect(parseCommand({ t: 'magic', side: 'light', target: 3 })).toEqual({ t: 'magic', side: 'light' });
        expect(parseCommand({ t: 'magic', side: 'grey', target: 1 })).toBeNull();
        expect(parseCommand({ t: 'power', side: 'dark', target: 1 })).toBeNull();
    });
});
describe('contrato do snapshot', () => {
    it('NFR8 e um cubo 2x2x2 (8 cubos sem repetir)', () => {
        const cells = PIECE_CELLS.NFR8;
        expect(cells).toHaveLength(8);
        expect(new Set(cells.map((c) => c.join(','))).size).toBe(8);
        expect(MAGIC.piecesPerCharge).toBe(8);
    });
    it('effectBase: stress:<id> vira stress; o resto e o proprio id', () => {
        expect(effectBase('stress:12')).toBe('stress');
        expect(effectBase('cors')).toBe('cors');
    });
    it('snapshot ao vivo tem magic por vaga e events', () => {
        const m = new Match(cfg(2));
        const snap = m.snapshot();
        expect(snap.events).toEqual([]);
        expect(snap.seats[0].magic).toEqual({ charge: MODES.SURVIVAL.startCharges, progress: 0, cooldownTicks: 0, shield: false });
        m.free();
    });
    it('targetsOf: outras vagas vivas e nao finalizadas', () => {
        const m = new Match(cfg(4));
        expect(m.targetsOf(1)).toEqual([0, 2, 3]);
        m.seats[2].eliminated = true;
        m.seats[3].finished = true;
        expect(m.targetsOf(1)).toEqual([0]);
        expect(m.targetsOf(0)).toEqual([1]);
        m.free();
    });
});
describe('fixture packages/shared/fixtures/snapshot-7.json', () => {
    it('tem as mesmas chaves do snapshot ao vivo (partida e vaga)', () => {
        const m = new Match(cfg(1));
        const live = m.snapshot();
        m.free();
        expect(Object.keys(fixture).sort()).toEqual(Object.keys(live).sort());
        for (const s of fixture.seats) {
            expect(Object.keys(s).sort()).toEqual(Object.keys(live.seats[0]).sort());
            expect(Object.keys(s.magic).sort()).toEqual(Object.keys(live.seats[0].magic).sort());
        }
    });
    it('7 vagas, todos os EFFECT_IDS, todos os tipos de evento, NFR8 e um teleporte', () => {
        expect(fixture.seats).toHaveLength(7);
        const used = new Set(fixture.seats.flatMap((s) => s.effects.map((e) => effectBase(e.id))));
        expect([...used].sort()).toEqual([...EFFECT_IDS].sort());
        const types = ['cast', 'hit', 'blocked', 'land', 'lost', 'charge'];
        expect(new Set(fixture.events.map((e) => e.type))).toEqual(new Set(types));
        const bodies = fixture.seats.flatMap((s) => s.bodies);
        expect(bodies.some((b) => b.kind === 'NFR8')).toBe(true);
        expect(bodies.some((b) => b.snap === true)).toBe(true);
        expect(new Set(bodies.map((b) => b.id)).size).toBe(bodies.length);
    });
    it('eventos e corpos so usam chaves do contrato (a arena programa em cima da fixture)', () => {
        const eventKeys = new Set(['tick', 'type', 'from', 'to', 'side', 'character']);
        for (const e of fixture.events) {
            expect(Object.keys(e).filter((k) => !eventKeys.has(k))).toEqual([]);
            expect(Number.isInteger(e.tick) && Number.isInteger(e.from)).toBe(true);
            if (e.to !== undefined)
                expect(Number.isInteger(e.to)).toBe(true);
            if (e.side !== undefined)
                expect(['light', 'dark']).toContain(e.side);
        }
        const bodyKeys = new Set(['id', 'kind', 'pos', 'rot', 'snap']);
        const kinds = Object.keys(PIECE_CELLS);
        for (const b of fixture.seats.flatMap((s) => s.bodies)) {
            expect(Object.keys(b).filter((k) => !bodyKeys.has(k))).toEqual([]);
            expect(kinds).toContain(b.kind);
        }
    });
});
