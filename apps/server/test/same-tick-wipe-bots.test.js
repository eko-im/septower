// R36: casos reais do gate de 1920 (7 bots do servidor, elenco como winrate.test.ts). No main as ultimas
// vagas de pe saiam no mesmo tick e a partida ia sem vencedor ate o teto de 300 s. Casos de b343517
// (com as vidas do #139); em 577ba25 eram PUZZLE INTERN 5144, PLENO 5004 e 5115.
// Com a regra: acaba no tick da saida, e vence a torre mais alta entre as que sairam juntas.
import { describe, expect, it } from 'vitest';
import { Match, Rng, ROSTER, PHYSICS, initPhysics } from '@septower/shared';
import { botTurn } from '../src/room.js';
function castOf(seed) {
    const pool = ROSTER.map((r) => r.id);
    const r = new Rng(seed ^ 0x5eed);
    for (let i = pool.length - 1; i > 0; i--) {
        const j = r.int(i + 1);
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 7);
}
const CASES = [['SURVIVAL', 'FRIDAY_18H', 5040]];
describe('R36: 7 bots, ultimas de pe saem juntas', () => {
    it.each(CASES)('%s %s seed %i: acaba no tick da saida, vence a mais alta das ultimas', async (mode, difficulty, seed) => {
        await initPhysics();
        const cast = castOf(seed);
        const m = new Match({ seed, seats: cast.map((character) => ({ character })), mode, difficulty, episode: 1, theme: 'datacenter' });
        const bots = cast.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(seed * 31 + i) }));
        let before = [];
        let alive = m.seats.map((s) => s.index);
        while (m.winner === null && m.tick < 300 * PHYSICS.tickHz) {
            for (const b of bots)
                for (const c of botTurn(m, b))
                    m.push(b.matchIndex, c);
            before = alive;
            m.step();
            alive = m.seats.filter((s) => !s.eliminated).map((s) => s.index);
        }
        // O caso: no tick do fim, 2+ sairam juntas e nenhuma ficou de pe.
        expect(alive).toEqual([]);
        expect(before.length).toBeGreaterThan(1);
        expect(m.tick).toBeLessThan(60 * PHYSICS.tickHz);
        expect(before).toContain(m.winner);
        const h = m.snapshot().seats.map((s) => Math.round(s.height * 100));
        expect(h[m.winner]).toBe(Math.max(...before.map((i) => h[i])));
        m.free();
    }, 120_000);
});
