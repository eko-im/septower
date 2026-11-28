// Entrada: npm start. Le o ambiente e sobe o servidor.
import { fileURLToPath } from 'node:url';
import { startServer } from './server.js';

const apps = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
const dev = process.env.SEPTOWER_DEV_GOAL_HEIGHT;
const server = await startServer({
  port,
  ...(process.env.HOST ? { host: process.env.HOST } : {}),
  ...(process.env.PUBLIC_URL ? { publicUrl: process.env.PUBLIC_URL } : {}),
  ...(dev ? { devGoalHeight: Number(dev) } : {}),
  staticDirs: { arena: `${apps}arena/dist`, play: `${apps}controller/dist` },
});
console.log(`septower: arena ${server.url}/arena/  controle ${server.url}/play/  ws ${server.url.replace('http', 'ws')}/ws`);
if (!process.env.PUBLIC_URL) console.log('PUBLIC_URL ausente: o QR usa o primeiro IPv4 da LAN');
const stop = () => { void server.close().then(() => process.exit(0)); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
