// Issue #33 (auditoria r4): vitorias por personagem na faixa 0,5x-1,5x da media.
// Amostra pequena e fixa (CI rapido) com os bots do servidor. Com 60 partidas cada personagem
// aparece ~35 vezes e o desvio da razao fica perto de 0,45, entao a faixa aqui e larga (2,5x):
// pega outlier grande (Nelcael antigo: 4,0x nesta amostra), nao mede o 0,5x-1,5x fino.
// Piso 0,45x: nestas seeds o Aurelio antigo (+1,5 s na chegada) da 0,39x; o menor hoje e 0,51x (Rose).
// shortcut: piso grosso; o 0,5x fino pede ~1920 partidas (ver o relatorio do PR), fora do CI.
import { describe, expect, it } from 'vitest';
import { Match, Rng, ROSTER, PHYSICS, initPhysics, type CharacterId } from '@septower/shared';
import { botTurn, type Bot } from '../src/room.js';

const SEEDS = 60;
const MAX_RATIO = 2.5;
const MIN_RATIO = 0.45;
const SEATS = 7;
const CAP = 120 * PHYSICS.tickHz;

/** Elenco sorteado por seed: todo par de personagens se encontra por igual. */
function castOf(seed: number): CharacterId[] {
  const pool = ROSTER.map((r) => r.id);
  const r = new Rng(seed ^ 0x5eed);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = r.int(i + 1);
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, SEATS);
}

describe('vitorias por personagem (RACE INTERN, 7 bots, seeds fixas)', () => {
  it(`todo personagem fica entre 0,45x e 2,5x a media em ${SEEDS} partidas`, async () => {
    await initPhysics();
    const wins = new Map<CharacterId, number>();
    const seen = new Map<CharacterId, number>();
    for (let k = 0; k < SEEDS; k++) {
      const seed = 5000 + k;
      const cast = castOf(seed);
      const m = new Match({ seed, seats: cast.map((character) => ({ character })), mode: 'RACE', difficulty: 'INTERN', episode: 1, theme: 'vek' });
      const bots: Bot[] = cast.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(seed * 31 + i) }));
      while (m.winner === null && m.tick < CAP) {
        for (const b of bots) for (const c of botTurn(m, b)) m.push(b.matchIndex, c);
        m.step();
        if (m.tick % 4 === 0) m.snapshot();
      }
      for (const c of cast) seen.set(c, (seen.get(c) ?? 0) + 1);
      if (m.winner !== null) wins.set(cast[m.winner]!, (wins.get(cast[m.winner]!) ?? 0) + 1);
      m.free();
    }
    const rate = [...seen].map(([c, n]) => [c, (wins.get(c) ?? 0) / n] as const);
    const mean = rate.reduce((a, [, r]) => a + r, 0) / rate.length;
    const ratio = Object.fromEntries(rate.map(([c, r]) => [c, +(r / mean).toFixed(2)]));
    console.log('vitorias / media:', JSON.stringify(ratio));
    for (const [c, x] of Object.entries(ratio)) {
      expect(x, c).toBeLessThanOrEqual(MAX_RATIO);
      expect(x, c).toBeGreaterThanOrEqual(MIN_RATIO);
    }
  }, 240_000);
});
