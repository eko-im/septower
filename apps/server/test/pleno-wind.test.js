// R4 tuning #1 (issue #33): vento do PLENO x0,67. Trava a perda de blocos do ep. 1 nas seeds da auditoria
// (reports/septower-gameplay-baseline, harness com seeds 5000..5023, 7 bots do servidor, rodizio dos 12).
import { describe, expect, it } from 'vitest';
import { Match, Rng, ROSTER, PHYSICS, initPhysics } from '@septower/shared';
import { botTurn } from '../src/room.js';
const S = PHYSICS.tickHz;
const IDS = ROSTER.map((r) => r.id);
function race(k) {
    const seed = 5000 + k;
    const cast = Array.from({ length: 7 }, (_, i) => IDS[(k * 7 + i) % IDS.length]);
    const m = new Match({ seed, seats: cast.map((character) => ({ character })), mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'datacenter' });
    m.mode = { ...m.mode, goalHeight: 12 };
    const bots = cast.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(seed * 31 + i) }));
    while (m.winner === null && m.tick < 180 * S) {
        for (const b of bots)
            for (const c of botTurn(m, b))
                m.push(b.matchIndex, c);
        m.step();
        if (m.tick % 4 === 0)
            m.snapshot(); // como o servidor: esvazia eventos
    }
    const lost = m.seats.reduce((a, s) => a + s.lostBlocks, 0);
    const spawned = m.seats.reduce((a, s) => a + s.piecesSpawned, 0);
    const final = JSON.stringify(m.snapshot());
    m.free();
    return { lost, spawned, final };
}
describe('PLENO ep. 1 (vento x0,67)', () => {
    it('perda de blocos <= 25% nas 24 seeds da auditoria', async () => {
        await initPhysics();
        let lost = 0;
        let spawned = 0;
        for (let k = 0; k < 24; k++) {
            const r = race(k);
            lost += r.lost;
            spawned += r.spawned;
        }
        console.log(`PLENO ep1 24 seeds: perda ${((100 * lost) / spawned).toFixed(1)}% (${lost}/${spawned})`);
        expect(lost / spawned).toBeLessThanOrEqual(0.25);
    }, 180_000);
    it('mesma seed duas vezes da o mesmo snapshot final', async () => {
        await initPhysics();
        expect(race(0).final).toBe(race(0).final);
    }, 60_000);
});
