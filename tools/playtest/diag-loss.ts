// Repro do achado "quase todo bloco se perde" e "altura de 400 m": 1 vaga, so hard drop, sem giro. Uso: npx tsx tools/playtest/diag-loss.ts
import { Match, initPhysics, type CharacterId } from '@septower/shared';
await initPhysics();
for (const [seats, ep, every] of [[1,2,90],[1,1,90],[7,2,90],[1,2,240],[1,2,30]] as const) {
  const m = new Match({ seed: 3, seats: Array.from({length: seats}, () => ({ character: null as CharacterId | null })), mode: 'RACE', difficulty: 'PLENO', episode: ep, theme: 'datacenter' });
  (m as { mode: Match['mode'] }).mode = { ...m.mode, goalHeight: 1000 };
  let firstLost = -1;
  for (let k = 0; k < 120 * 60; k++) { if (k % every === 0) for (let i = 0; i < seats; i++) m.push(i, { t: 'hard' }); m.step(); if (firstLost < 0 && m.seats[0]!.lostBlocks > 0) firstLost = m.seats[0]!.piecesSpawned; }
  const s = m.seats[0]!;
  console.log(`seats=${seats} ep=${ep} dropEvery=${every}: spawned=${s.piecesSpawned} landedNow=${s.landed.length} lost=${s.lostBlocks} firstLostAtPiece=${firstLost} h=${m.towerHeight(s).toFixed(1)}`);
  m.free();
}
