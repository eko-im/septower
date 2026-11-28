// Primeira tela da arena (#33, E1 da auditoria r5): nome do jogo, palco do elenco e torre demo nao podem sumir.
// O DOM real e medido em shots.mjs (checkLanding, 1080p e 720p); aqui, sem navegador, a fonte e a torre demo.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIXTURE, LOBBY_TOWER_M, lobbyDemo } from '../src/demo.js';

const ui = readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8');
const shots = readFileSync(new URL('../scripts/shots.mjs', import.meta.url), 'utf8');
const lobbySrc = ui.slice(ui.indexOf('export class Lobby'), ui.indexOf('export class Hud'));

describe('primeira tela da arena', () => {
  it('o lobby monta o titulo SEPTOWER, o "como jogar" em 3 passos e o palco', () => {
    expect(lobbySrc).toMatch(/el\('h1', 'logo', 'SEPTOWER'\)/);
    expect(lobbySrc).toMatch(/el\('ol', 'howto'\)/);
    expect((lobbySrc.match(/\['[123]', '/g) ?? []).length).toBe(3);
    expect(lobbySrc).toMatch(/this\.root\.append\(brand, [^)]*el\('div', 'stage'\)\)/);
  });

  it('shots.mjs reprova titulo ausente, palco cortado e META em cima do HUD (1080p e 720p)', () => {
    expect(shots).toMatch(/checkLanding\('lobby', /);
    expect(shots).toMatch(/checkLanding\('lobby 720p', /);
    expect(shots).toMatch(/logo\.textContent === 'SEPTOWER'/);
    expect(shots).toMatch(/report\.goalLabel\.hits\.length/);
  });

  it('torre demo: uma por vaga, com o boneco da sala, sobe e fica inteira quando parada', () => {
    const d = lobbyDemo(FIXTURE);
    const chars = ['lauma', null, 'pablo'] as const;
    const still = d.snapshot(0, chars, true);
    expect(still.seats.map((s) => s.character)).toEqual(chars);
    expect(still.events).toEqual([]);
    for (const s of still.seats) {
      expect(s.bodies.length).toBeGreaterThan(3);
      expect(s.height).toBeGreaterThanOrEqual(LOBBY_TOWER_M - 1);
      expect(s.height).toBeLessThanOrEqual(LOBBY_TOWER_M + 1);
      expect(s.effects).toEqual([]);
    }
    const ids = new Set(d.shapes.map((x) => x.id));
    for (const s of still.seats) for (const b of s.bodies) expect(ids.has(b.id), `forma ${b.id}`).toBe(true);
    // Em movimento a pilha nasce baixa e cresce: o comeco do ciclo tem menos corpos que a torre parada.
    const early = d.snapshot(0, ['lauma'], false).seats[0]!;
    expect(early.bodies.length).toBeLessThan(still.seats[0]!.bodies.length);
  });
});
