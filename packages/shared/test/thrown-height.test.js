// #82: bloco arremessado no ar segue em `landed`, mas nao e torre: nao conta altura.
// E a peca nova tem de nascer acima dele, senao pousa dentro e o Rapier lanca a pilha.
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, PHYSICS, initPhysics } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
describe('#82 corpo no ar fora da torre', () => {
    it('nao conta em towerHeight, e a peca nova nasce acima dele', () => {
        const m = new Match({ seed: 42, seats: [{ character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter' });
        const s = m.seats[0];
        while (s.landed.length < 3)
            m.step();
        const tower = m.towerHeight(s);
        expect(tower).toBeGreaterThan(0.5);
        // Um bloco da torre "arremessado": parado no ar a 30 m, sem nada embaixo (o topo de um arco).
        const thrown = s.landed[s.landed.length - 1];
        thrown.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        thrown.setTranslation({ x: s.originX, y: 30, z: 0 }, true);
        const rest = m.towerHeight(s);
        expect(rest).toBeLessThanOrEqual(tower);
        expect(rest).toBeGreaterThan(0.5); // a torre que ficou embaixo segue contando
        const n = s.landed.length;
        for (let i = 0; s.landed.length === n && i < PHYSICS.tickHz * 20; i++) {
            m.push(0, { t: 'hard' });
            m.step();
        }
        expect(s.landed.length).toBe(n + 1);
        expect(s.active.body.translation().y).toBeGreaterThan(30);
        m.free();
    });
});
