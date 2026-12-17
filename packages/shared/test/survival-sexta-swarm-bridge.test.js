// R22 (issue #33): SURVIVAL Sexta 18h. A light do Tavio (leva o bloco mais torto para z=0) e a viga do Otto
// derrubavam a propria torre 3D: Tavio 0,09x e Otto 0,02x a media (1920 partidas, 7 bots do servidor,
// seeds 5000-6919). Na SURVIVAL Sexta 18h a light do Tavio nao faz nada e a viga dura 0 s; o resto segue igual.
// A PUZZLE fica com tavio-puzzle-swarm.test.ts e otto-puzzle-bridge.test.ts.
// Ver reports/septower-r22-survival-tavio.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, Match, PHYSICS, SUPREME, initPhysics, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const MODES_HERE = ['RACE', 'SURVIVAL'];
const off = (mode, d) => mode === 'SURVIVAL' && d === 'FRIDAY_18H';
/** Pousa 1 peca, inclina o bloco pousado, lanca a light do Tavio e diz se o bloco voltou a ficar reto. */
const swarmFixes = (mode, difficulty) => {
    const m = new Match({ seed: 42, seats: [{ character: 'tavio' }, { character: null }], mode, difficulty, episode: 2, theme: 'datacenter' });
    const seat = m.seats[0];
    m.push(0, { t: 'hard' });
    for (let i = 0; i < 600 && seat.landed.length === 0; i++)
        m.step();
    const b = seat.landed[0];
    b.setRotation({ x: 0.2588, y: 0, z: 0, w: 0.9659 }, true); // 30 graus em x
    seat.charge = 1;
    m.push(0, { t: 'magic', side: 'light' });
    m.step();
    const r = b.rotation();
    m.free();
    return Math.abs(r.x) < 1e-3 && Math.abs(r.z) < 1e-3;
};
/** Ticks de efeito `fx` depois de 1 magia light e 1 passo (a partida comeca com 1 carga). */
const fxAfterLight = (mode, difficulty, character, fx) => {
    const m = new Match({ seed: 42, seats: [{ character }, { character: null }], mode, difficulty, episode: 1, theme: 'datacenter' });
    m.push(0, { t: 'magic', side: 'light' });
    m.step();
    const v = m.seats[0].fx.get(fx) ?? 0;
    m.free();
    return v;
};
describe('SURVIVAL Sexta 18h: light do Tavio e viga do Otto (R22)', () => {
    it('Tavio: a light nao mexe so na SURVIVAL Sexta 18h; RACE e SURVIVAL nos outros niveis endireitam', () => {
        for (const d of Object.keys(DIFFICULTIES)) {
            for (const mode of MODES_HERE)
                expect(swarmFixes(mode, d), `${mode}/${d}`).toBe(!off(mode, d));
        }
    });
    it('Otto: viga de 0 s so na SURVIVAL Sexta 18h; RACE e SURVIVAL nos outros niveis: a do roster', () => {
        const full = Math.round(SUPREME.otto.bridgeSeconds * PHYSICS.tickHz);
        for (const d of Object.keys(DIFFICULTIES)) {
            for (const mode of MODES_HERE) {
                const v = fxAfterLight(mode, d, 'otto', 'bridge');
                if (off(mode, d))
                    expect(v, `${mode}/${d}`).toBe(0);
                else
                    expect(v, `${mode}/${d}`).toBeGreaterThan(full - 3);
            }
        }
    });
    it('SURVIVAL Sexta 18h: a light dos outros segue igual (laser do Dimas)', () => {
        const laser = Math.round(SUPREME.dimas.laserSeconds * PHYSICS.tickHz);
        expect(fxAfterLight('SURVIVAL', 'FRIDAY_18H', 'dimas', 'laser')).toBeGreaterThan(laser - 3);
    });
});
