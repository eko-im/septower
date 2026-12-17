import { readFile } from 'node:fs/promises';
import { beforeAll, expect, it } from 'vitest';
import { initPhysics, matchRules } from '@septower/shared';
import { DUEL_GOAL_HEIGHT, newDuelMatch } from '../src/server.js';
beforeAll(() => initPhysics());
it('o duelo termina a 12 m, a meta que as telas e o README mostram, e não herda a meta da RACE INTERN', async () => {
    const match = newDuelMatch(1);
    try {
        expect(DUEL_GOAL_HEIGHT).toBe(12);
        expect(match.mode.goalHeight).toBe(12);
        expect(matchRules('RACE', 'INTERN').goalHeight).not.toBe(12);
        const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');
        expect(await read('../arena/arena.js')).toMatch(/const goal = 12;/);
        expect(await read('../controller/index.html')).toMatch(/a <strong>12 m<\/strong>/);
        expect(await read('../../../README.md')).toMatch(/O segundo celular inicia a corrida\. Empilhe até 12 m/);
    }
    finally {
        match.free();
    }
});
