// Repro do achado "blocos perdidos e altura": 7 bots direto no Match, 90 s, sem rede. Uso: npx tsx tools/playtest/diag-height.ts [nomagic]
import { Match, Rng, initPhysics, type CharacterId } from '@septower/shared';
import { botTurn, type Bot } from '../../apps/server/src/room.js';
await initPhysics();
const CAST: CharacterId[] = ['aurelio', 'pablo', 'nelcael', 'lauma', 'fernando', 'emilson', 'frederico'];
const magic = process.argv[2] !== 'nomagic';
const m = new Match({ seed: 11, seats: CAST.map((character) => ({ character })), mode: 'RACE', difficulty: 'PLENO', episode: 2, theme: 'vek' });
(m as { mode: Match['mode'] }).mode = { ...m.mode, goalHeight: 1000 };
const bots: Bot[] = CAST.map((_, i) => ({ matchIndex: i, rng: new Rng(500 + i) }));
const maxH = CAST.map(() => 0); const firstBig: (string | null)[] = CAST.map(() => null);
const casts: string[] = [];
for (let k = 0; k < 120 * 90; k++) {
  for (const b of bots) if (m.tick % 90 === b.matchIndex % 90) for (const c of botTurn(m, b)) { if (!magic && c.t === 'magic') continue; m.push(b.matchIndex, c); }
  m.step();
  if (m.tick % 4 === 0) { const s = m.snapshot(); for (const e of s.events) if (e.type === 'cast') casts.push(`${e.tick}:${e.character}:${e.side}${e.to ?? ''}`); }
  m.seats.forEach((s, i) => { const h = m.towerHeight(s); if (h > maxH[i]!) maxH[i] = h; if (h > 40 && !firstBig[i]) firstBig[i] = `tick ${m.tick} h=${h.toFixed(1)} landed=${s.landed.length} lastcasts=${casts.slice(-3).join(',')}`; });
}
const snap = m.snapshot();
console.log(JSON.stringify({ magic, seats: snap.seats.map((s, i) => ({ c: CAST[i], h: s.height.toFixed(1), maxH: maxH[i]!.toFixed(1), lost: s.lostBlocks, landedNow: m.seats[i]!.landed.length, spawned: m.seats[i]!.piecesSpawned, big: firstBig[i] })) }, null, 1));
