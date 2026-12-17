// Auditoria 2 (septower-audit.md), os dois P1:
// Q1: a RACE podia nunca acabar (vidas infinitas, so acaba quem segura a meta).
// F1: torre 35-40 m acima da meta nao vencia: a espera de 3 s e maior que a queda de 1 peca
//     e cada pouso (ou bloco caindo fora da torre) zerava a conta.
import { beforeAll, describe, expect, it } from 'vitest';
import { MODES, Match, PHYSICS, initPhysics } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const S = PHYSICS.tickHz;
/** Uma vaga parada (ninguem toca no celular): as pecas caem sozinhas no centro. */
function idle(difficulty, episode, seed, seconds, goalHeight) {
    const m = new Match({ seed, seats: [{ character: null }], mode: 'RACE', difficulty, episode, theme: 'arcane' });
    if (goalHeight !== undefined)
        m.mode = { ...m.mode, goalHeight };
    while (m.winner === null && m.tick < seconds * S)
        m.step();
    const out = { winner: m.winner, finished: m.seats[0].finished, seconds: m.tick / S };
    m.free();
    return out;
}
describe('F1: torre acima da meta vence (auditoria 2)', () => {
    // Casos medidos na auditoria: 35 m e 40 m de torre, 73% e 82% do tempo acima da meta, sem vencer.
    // Os 170 s ficam abaixo do tempo-limite: so a chegada (finished) conta aqui.
    it('PLENO ep. 2 seed 3, parado: chega e segura a meta', () => {
        const r = idle('PLENO', 2, 3, 170);
        expect(r.finished).toBe(true);
        expect(r.winner).toBe(0);
    }, 120_000);
    it('FRIDAY_18H ep. 2 seed 2, parado: chega e segura a meta', () => {
        const r = idle('FRIDAY_18H', 2, 2, 170);
        expect(r.finished).toBe(true);
        expect(r.winner).toBe(0);
    }, 120_000);
});
describe('Q1: a RACE sempre acaba (auditoria 2)', () => {
    it('RACE tem tempo-limite finito; os outros modos nao mudam', () => {
        expect(Number.isFinite(MODES.RACE.timeLimitSeconds)).toBe(true);
        expect(MODES.SURVIVAL.timeLimitSeconds).toBe(Infinity);
        expect(MODES.PUZZLE.timeLimitSeconds).toBe(Infinity);
    });
    // Caso medido com a meta de 12 m; o STAFF agora corre ate 9 m (R7) e esta torre chegaria.
    it('STAFF ep. 1 seed 1, parado, meta 12 m (14,5 m, nunca chega): acaba no tempo-limite e a vaga vence', () => {
        const limit = MODES.RACE.timeLimitSeconds;
        const r = idle('STAFF', 1, 1, limit + 5, 12);
        expect(r.winner).toBe(0);
        expect(r.finished).toBe(false);
        expect(r.seconds).toBeLessThanOrEqual(limit + 1 / S);
    }, 120_000);
    it('no tempo-limite vence a torre mais alta, nao a vaga 0', () => {
        for (const tall of [0, 1]) {
            const m = new Match({ seed: 1, seats: [{ character: null }, { character: null }], mode: 'RACE', difficulty: 'INTERN', episode: 1, theme: 'arcane' });
            m.towerHeight = (s) => (s.index === tall ? 8 : 5);
            m.tick = MODES.RACE.timeLimitSeconds * S - 1;
            m.step();
            expect(m.winner).toBe(tall);
            m.free();
        }
    });
    it('endNow (botao Encerrar da TV): vence o mais alto na hora; vaga eliminada nao vence', () => {
        const m = new Match({ seed: 1, seats: [{ character: null }, { character: null }, { character: null }], mode: 'SURVIVAL', difficulty: 'INTERN', episode: 1, theme: 'arcane' });
        m.towerHeight = (s) => [3, 9, 6][s.index];
        m.seats[1].eliminated = true;
        m.endNow();
        expect(m.winner).toBe(2);
        m.endNow(); // segunda chamada nao troca o vencedor
        expect(m.winner).toBe(2);
        m.free();
    });
});
