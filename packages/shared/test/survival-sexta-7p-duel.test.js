// R28: o duelo vale tambem com 6 vagas (seats >= 6); ver survival-sexta-6p-duel.test.ts.
// R26 (issue #33): SURVIVAL Sexta 18h com 7 vagas. Com 2 vidas (R25) a sessao (ep. 1-4) ainda passava de 180 s
// em 10 de 80 seeds (sim playtest, main e1ca9d5); com 3 e 5 vagas, 0 de 80. A cauda era o duelo final (sobram 2
// torres): mediana 8 s, ate 122 s. Aqui, quando sobram 2 torres, cada uma fica com no maximo 1 vida e a peca cai
// 1,5x mais rapido. Ver reports/septower-r26-survival-sexta-7p.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, Match, initPhysics } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const MODE_IDS = ['RACE', 'SURVIVAL', 'PUZZLE'];
function match(mode, difficulty, seats) {
    return new Match({ seed: 42, seats: Array.from({ length: seats }, () => ({ character: null })), mode, difficulty, episode: 1, theme: 'datacenter' });
}
describe('SURVIVAL Sexta 18h com 7 vagas: duelo final (R26)', () => {
    it('com 2 torres de pe: 1 vida e queda 1,5x so na SURVIVAL Sexta 7p; antes disso e no resto, nada muda', () => {
        for (const d of Object.keys(DIFFICULTIES)) {
            for (const mode of MODE_IDS) {
                for (let seats = 2; seats <= 7; seats++) {
                    const m = match(mode, d, seats);
                    const lives = m.mode.lives;
                    const fall = m.fallSpeed(m.seats[0]);
                    for (let i = seats - 1; i >= 3; i--)
                        m.forfeit(i);
                    // 3 de pe: ainda nao e duelo
                    if (seats >= 3) {
                        expect(m.seats[0].lives, `3 de pe ${mode}/${d}/${seats}p`).toBe(lives);
                        expect(m.fallSpeed(m.seats[0]), `3 de pe ${mode}/${d}/${seats}p`).toBe(fall);
                        m.forfeit(2);
                    }
                    const duel = mode === 'SURVIVAL' && d === 'FRIDAY_18H' && seats >= 6;
                    // R36 (#100): Sexta 3-5 vagas, SURVIVAL e PUZZLE: no duelo pelo menos 2 vidas (duelLives), queda igual.
                    const floor = mode !== 'RACE' && d === 'FRIDAY_18H' && seats >= 3 && seats <= 5 ? 2 : 0;
                    const want = duel ? 1 : Math.max(lives, floor);
                    for (const s of [m.seats[0], m.seats[1]]) {
                        expect(s.lives, `vidas ${mode}/${d}/${seats}p`).toBe(want);
                        expect(m.fallSpeed(s), `queda ${mode}/${d}/${seats}p`).toBeCloseTo(duel ? fall * 1.5 : fall, 9);
                    }
                    expect(m.snapshot().seats[0].lives ?? Infinity, `snapshot ${mode}/${d}/${seats}p`).toBe(want);
                    expect(m.winner, `${mode}/${d}/${seats}p`).toBe(null);
                    m.free();
                }
            }
        }
    });
    it('SURVIVAL Sexta 7p: vaga com 1 vida no duelo cai no primeiro bloco perdido; a ultima de pe vence', () => {
        const m = match('SURVIVAL', 'FRIDAY_18H', 7);
        for (let i = 6; i >= 2; i--)
            m.forfeit(i);
        expect(m.seats.filter((s) => !s.eliminated).length).toBe(2);
        expect(m.seats[0].lives).toBe(1);
        m.forfeit(1);
        m.step();
        expect(m.winner).toBe(0);
        m.free();
    });
});
