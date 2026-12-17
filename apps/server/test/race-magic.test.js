// Auditoria r4: a corrida dura ~13 s e cada jogador lancava ~1 magia (recarga de 20 s).
// Guarda: com a economia de MODES.RACE, os bots do servidor lancam >= 2 magias por jogador por corrida.
// STAFF (3D, corrida ~40 s) usa DIFFICULTIES.STAFF.raceMagic: sem ela eram 9 magias e 38,9% de perda.
import { describe, expect, it } from 'vitest';
import { Match, Rng, ROSTER, PHYSICS, initPhysics } from '@septower/shared';
import { botTurn } from '../src/room.js';
const ids = ROSTER.map((r) => r.id);
const SEEDS = 12; // rodizio: os 12 personagens aparecem por igual
async function races(difficulty, episode) {
    await initPhysics();
    let casts = 0;
    let seats = 0;
    let zero = 0;
    let lost = 0;
    let spawned = 0;
    for (let k = 0; k < SEEDS; k++) {
        const seed = 5000 + k;
        const cast = Array.from({ length: 7 }, (_, i) => ids[(k * 7 + i) % ids.length]);
        const m = new Match({ seed, seats: cast.map((character) => ({ character })), mode: 'RACE', difficulty, episode, theme: 'datacenter' });
        const bots = cast.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(seed * 31 + i) }));
        while (m.winner === null && m.tick < 180 * PHYSICS.tickHz) {
            for (const b of bots)
                for (const c of botTurn(m, b))
                    m.push(b.matchIndex, c);
            m.step();
            if (m.tick % 4 === 0)
                m.snapshot();
        }
        expect(m.winner).not.toBeNull();
        for (const s of m.seats) {
            casts += s.casts;
            seats++;
            if (s.casts === 0)
                zero++;
            lost += s.lostBlocks;
            spawned += s.piecesSpawned;
        }
        m.free();
    }
    const perPlayer = casts / seats;
    console.log(`${difficulty} ep${episode}: magias por jogador ${perPlayer.toFixed(2)}, sem magia ${zero}/${seats}, perda ${((100 * lost) / spawned).toFixed(1)}%`);
    return { perPlayer, zero, loss: lost / spawned };
}
describe('RACE: magia conta na corrida', () => {
    it.each([['INTERN', 1], ['PLENO', 2]])('%s ep. %s, 7 bots, %#: >= 2 magias por jogador; ninguem sem magia', async (difficulty, episode) => {
        const r = await races(difficulty, episode);
        expect(r.perPlayer).toBeGreaterThanOrEqual(2);
        expect(r.zero).toBe(0);
    }, 180_000);
    it('STAFF ep. 1 (3D), 7 bots: 2..3 magias por jogador e perda <= 25%', async () => {
        const r = await races('STAFF', 1);
        expect(r.perPlayer).toBeGreaterThanOrEqual(2);
        expect(r.perPlayer).toBeLessThanOrEqual(3);
        expect(r.loss).toBeLessThanOrEqual(0.25);
    }, 400_000);
});
