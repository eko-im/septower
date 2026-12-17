// R3 race fix: RACE tem de ser vencivel por quem joga bem, com a fisica honesta.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, PHYSICS, initPhysics, placerCommand } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const S = PHYSICS.tickHz;
/**
 * Limite de tempo: o encaixe perfeito precisa de 12 m x 4 colunas = 48 celulas = 12 pecas no
 * 2,5D e (meta do STAFF, 9 m) 9 camadas de 4x4 = 144 celulas = 36 pecas no 3D. No ritmo do bot do
 * servidor (hard drop 90 ticks = 0,75 s depois de nascer) mais os 3 s de contagem, isso da ~12 s e
 * ~30 s (medido: 12,4 s e 30,1 s; o 3D com 12 m dava 39,7 s). O limite e folgado, para pegar regressao sem ser fragil.
 */
const CASES = [
    { difficulty: 'INTERN', limitSeconds: 25 },
    { difficulty: 'STAFF', limitSeconds: 80 },
];
describe('RACE vencivel (r3 race fix)', () => {
    for (const { difficulty, limitSeconds } of CASES) {
        it(`${difficulty}, 7 vagas, vento do ep. 1: bot de encaixe chega a meta e vence em < ${limitSeconds} s, perda <= 25%`, () => {
            const m = new Match({
                seed: 7, seats: Array.from({ length: 7 }, () => ({ character: null })),
                mode: 'RACE', difficulty, episode: 1, theme: 'arcane',
            });
            const bots = m.seats.map((_, i) => ({ matchIndex: i, paceTicks: 90 }));
            while (m.winner === null && m.tick < limitSeconds * S) {
                for (const b of bots) {
                    const c = placerCommand(m, b);
                    if (c)
                        m.push(b.matchIndex, c);
                }
                m.step();
            }
            const lost = m.seats.map((s) => s.lostBlocks / Math.max(1, s.lostBlocks + s.landed.length));
            console.log(`${difficulty}: vencedor ${m.winner} em ${(m.tick / S).toFixed(1)} s, perda por vaga ${lost.map((x) => (x * 100).toFixed(0) + '%').join(',')}`);
            expect(m.winner).not.toBeNull();
            expect(m.towerHeight(m.seats[m.winner])).toBeGreaterThanOrEqual(m.mode.goalHeight);
            for (const x of lost)
                expect(x).toBeLessThanOrEqual(0.25);
            m.free();
        }, 120_000);
    }
    it('2,5D: bloco pousado e empurrado a 1 m/s para pelo atrito em menos de 0,5 s', () => {
        const m = new Match({ seed: 7, seats: [{ character: null }], mode: 'RACE', difficulty: 'INTERN', episode: 2, theme: 'datacenter' });
        const s = m.seats[0];
        m.push(0, { t: 'hard' });
        while (s.landed.length === 0)
            m.step();
        m.run(S / 2);
        const b = s.landed[0];
        b.setLinvel({ x: 1, y: 0, z: 0 }, true);
        m.run(S / 2);
        expect(Math.abs(b.linvel().x)).toBeLessThan(0.05);
        m.free();
    });
});
