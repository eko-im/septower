// R3 race fix: a altura medida tem de ser uma torre de verdade, nao um corpo arremessado.
// O playtest headless (PR #9) mediu 400 a 4406 m: blocos jogados para o alto pela peca em queda.
import { describe, expect, it } from 'vitest';
import { Match, PHYSICS, Rng, SUPREME, initPhysics } from '@septower/shared';
import { botTurn } from '../src/room.js';
const S = PHYSICS.tickHz;
const CAST = ['bento', 'dimas', 'otto', 'dorval', 'brisa', 'zeno', 'ciro'];
describe('altura plausivel (r3 race fix)', () => {
    // STAFF so 30 s: com as torres de pe, o 3D custa ~7 ms por tick e o teste ficaria lento.
    // #59: so a seed 99 passava. 6 e 14 achavam corpo de outra vaga apoiando a torre (0,109 m e
    // 4,433 m acima das celulas no main 28925b4).
    // #82: com a trava do Dimas em 1,2 s (PR #75), a seed 6 deixava um bloco arremessado no ar
    // contando altura (42,4 m com 20 celulas). A trava muda so a partida; o caso fica aqui.
    const dimas = SUPREME.dimas;
    const lock = dimas.statusModalSeconds;
    const cases = [
        ['INTERN', 60, 6, lock], ['INTERN', 60, 6, 1.2], ['INTERN', 60, 14, lock], ['INTERN', 60, 99, lock], ['STAFF', 30, 99, lock],
    ];
    for (const [difficulty, seconds, seed, lockSeconds] of cases) {
        const tag = lockSeconds === lock ? '' : `, trava do Dimas ${lockSeconds} s`;
        it(`${difficulty} seed ${seed}${tag}, 7 bots com magia por ${seconds} s: altura <= celulas pousadas da vaga, todo tick`, async () => {
            await initPhysics();
            dimas.statusModalSeconds = lockSeconds;
            try {
                const m = new Match({ seed, seats: CAST.map((character) => ({ character })), mode: 'RACE', difficulty, episode: 1, theme: 'datacenter' });
                // Meta alta: ninguem termina, as torres crescem e tombam (onde um arremesso aparece).
                m.mode = { ...m.mode, goalHeight: 1000 };
                const bots = CAST.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(1000 + i) }));
                let worst = { over: -Infinity, h: 0, cells: 0, tick: 0, seat: 0 };
                let worstDx = 0;
                for (let t = 0; t < seconds * S; t++) {
                    for (const b of bots)
                        for (const c of botTurn(m, b))
                            m.push(b.matchIndex, c);
                    m.step();
                    for (const s of m.seats) {
                        // Topo fisico maximo: todas as celulas pousadas numa coluna so, 1 m cada
                        // (+ a viga do Otto, 1 m, que tambem fica no topo).
                        const cells = s.landed.reduce((n, b) => n + m.cellCenters(b).length, 0) + (s.bridge ? 1 : 0);
                        const h = m.towerHeight(s);
                        // Corpo pousado na faixa de outra vaga apoia a torre dela sem contar la: tem de sair como perdido.
                        for (const b of s.landed)
                            worstDx = Math.max(worstDx, Math.abs(b.translation().x - s.originX));
                        if (h - cells > worst.over)
                            worst = { over: h - cells, h, cells, tick: m.tick, seat: s.index };
                    }
                }
                console.log(`${difficulty} seed ${seed}: maior |x - origem| pousado = ${worstDx.toFixed(2)} m`);
                console.log(`${difficulty} seed ${seed}: pior altura - celulas = ${worst.over.toFixed(2)} m (h ${worst.h.toFixed(1)}, celulas ${worst.cells}, tick ${worst.tick}, vaga ${worst.seat})`);
                expect(worst.over).toBeLessThanOrEqual(0.05);
                expect(worstDx).toBeLessThanOrEqual(PHYSICS.seatSpacing / 2);
                m.free();
            }
            finally {
                dimas.statusModalSeconds = lock;
            }
        }, 120_000);
    }
});
