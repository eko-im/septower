// Entrada: npm start. Le o ambiente e sobe o servidor.
import { fileURLToPath } from 'node:url';
import { startServer } from './server.js';

const apps = fileURLToPath(new URL('../../', import.meta.url));
const port = Number(process.env.PORT ?? 8080);
const dev = process.env.SEPTOWER_DEV_GOAL_HEIGHT;
const seed = process.env.SEPTOWER_DEV_MATCH_SEED;
if (seed !== undefined && (!/^\d{1,10}$/.test(seed) || Number(seed) > 0x7fffffff)) {
  throw new Error('SEPTOWER_DEV_MATCH_SEED deve ser um inteiro entre 0 e 2147483647');
}
const server = await startServer({
  port,
  ...(process.env.HOST ? { host: process.env.HOST } : {}),
  ...(process.env.PUBLIC_URL ? { publicUrl: process.env.PUBLIC_URL } : {}),
  ...(process.env.SEPTOWER_ACCESS_KEY ? { accessKey: process.env.SEPTOWER_ACCESS_KEY } : {}),
  // Entrar com Google: so liga com os tres; dominios separados por virgula (claim hd do Workspace).
  ...(process.env.SEPTOWER_GOOGLE_CLIENT_ID && process.env.SEPTOWER_GOOGLE_CLIENT_SECRET && process.env.SEPTOWER_GOOGLE_DOMAINS
    ? { google: {
      clientId: process.env.SEPTOWER_GOOGLE_CLIENT_ID,
      clientSecret: process.env.SEPTOWER_GOOGLE_CLIENT_SECRET,
      domains: process.env.SEPTOWER_GOOGLE_DOMAINS.split(','),
    } }
    : {}),
  ...(dev ? { devGoalHeight: Number(dev) } : {}),
  ...(seed === undefined ? {} : { matchSeed: Number(seed) }),
  // No Fly todo pedido passa pelo proxy, que poe o IP real em Fly-Client-IP (FLY_APP_NAME so existe la).
  ...(process.env.FLY_APP_NAME ? { clientIpHeader: 'fly-client-ip' } : {}),
  staticDirs: { arena: `${apps}arena/dist`, play: `${apps}controller/dist` },
});
console.log(`septower: arena ${server.url}/arena/  controle ${server.url}/play/  ws ${server.url.replace('http', 'ws')}/ws`);
if (!process.env.PUBLIC_URL) console.log('PUBLIC_URL ausente: o QR usa o primeiro IPv4 da LAN');
const stop = () => { void server.close().then(() => process.exit(0)); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
