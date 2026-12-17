// R5 (issue #33): vento da Sexta 18h. Com x2 o RACE ep. 1 perdia ~42% dos blocos (botTurn, 9 seeds)
// e, com os bots "gente" do sim-playtest, quase nunca terminava em 240 s.
// Ver reports/septower-sexta-wind.md.
import { describe, expect, it } from 'vitest';
import { Match, Rng, ROSTER, PHYSICS, initPhysics } from '@septower/shared';
import { botTurn } from '../src/room.js';
const S = PHYSICS.tickHz;
const IDS = ROSTER.map((r) => r.id);
function race(k) {
    const seed = 9000 + k;
    const seats = [3, 5, 7][k % 3];
    const cast = Array.from({ length: seats }, (_, i) => IDS[(k * 7 + i) % IDS.length]);
    const m = new Match({ seed, seats: cast.map((character) => ({ character })), mode: 'RACE', difficulty: 'FRIDAY_18H', episode: 1, theme: 'datacenter' });
    const bots = cast.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(seed * 31 + i) }));
    while (m.winner === null && m.tick < 240 * S) {
        for (const b of bots)
            for (const c of botTurn(m, b))
                m.push(b.matchIndex, c);
        m.step();
        if (m.tick % 4 === 0)
            m.snapshot(); // como o servidor: esvazia eventos
    }
    const lost = m.seats.reduce((a, s) => a + s.lostBlocks, 0);
    const spawned = m.seats.reduce((a, s) => a + s.piecesSpawned, 0);
    const r = { finished: m.winner !== null, lost, spawned, final: JSON.stringify(m.snapshot()) };
    m.free();
    return r;
}
describe('FRIDAY_18H ep. 1 (vento x1,25)', () => {
    it('9 corridas terminam e a perda de blocos fica <= 25%', async () => {
        await initPhysics();
        let lost = 0;
        let spawned = 0;
        let finished = 0;
        for (let k = 0; k < 9; k++) {
            const r = race(k);
            lost += r.lost;
            spawned += r.spawned;
            if (r.finished)
                finished++;
        }
        console.log(`FRIDAY_18H ep1 9 seeds: perda ${((100 * lost) / spawned).toFixed(1)}% (${lost}/${spawned}), ${finished}/9 terminam`);
        expect(finished).toBe(9);
        expect(lost / spawned).toBeLessThanOrEqual(0.25);
    }, 300_000);
    it('mesma seed duas vezes da o mesmo snapshot final', async () => {
        await initPhysics();
        expect(race(0).final).toBe(race(0).final);
    }, 120_000);
});
