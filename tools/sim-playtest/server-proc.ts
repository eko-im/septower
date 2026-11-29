// Servidor real num processo proprio, como na sala: os celulares e a TV nao dividem o event loop com ele.
// Fala com o pai por IPC: manda { port }, responde 'stats' com server.stats(), fecha em 'close'.
// Relogio manual (#91): o tempo do jogo so anda em { step }, respondido com { stepped } depois do passo.
import { startServer } from '../../apps/server/src/server.js';

const opts = JSON.parse(process.argv[2] ?? '{}') as { seed: number; devGoalHeight?: number };
const server = await startServer({
  port: 0, host: '127.0.0.1', publicUrl: 'http://sim.local', staticDirs: { arena: '.', play: '.' }, matchSeed: opts.seed, manualClock: true,
  ...(opts.devGoalHeight !== undefined ? { devGoalHeight: opts.devGoalHeight } : {}),
});
process.on('message', (m) => {
  if (typeof m === 'object' && m !== null && 'step' in m) { server.step((m as { step: number }).step); process.send!({ stepped: true }); }
  if (m === 'stats') process.send!({ stats: server.stats() });
  if (m === 'close') void server.close().then(() => process.exit(0));
});
process.on('disconnect', () => process.exit(0));
process.send!({ port: server.port });
