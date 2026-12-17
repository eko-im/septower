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
// /** [decision] SIGTERM espera as partidas em curso (ate SEPTOWER_DRAIN_SECONDS) antes de fechar
//  · @context #77: deploy e migracao do Fly mandam SIGTERM; antes o processo fechava na hora e a partida morria
//  · @reason o deploy.yml ja espera live=0, mas uma partida pode comecar entre a checagem e a troca da maquina
//  · @impact fly.toml da 240 s (kill_timeout 300); sem a variavel (dev, testes) fecha na hora; SIGINT sempre fecha na hora */
const drainSeconds = Number(process.env.SEPTOWER_DRAIN_SECONDS ?? 0);
if (!Number.isFinite(drainSeconds) || drainSeconds < 0 || drainSeconds > 290) {
    throw new Error('SEPTOWER_DRAIN_SECONDS deve ficar entre 0 e 290 (kill_timeout do Fly e no maximo 300 s)');
}
const server = await startServer({
    port,
    ...(process.env.HOST ? { host: process.env.HOST } : {}),
    ...(process.env.PUBLIC_URL ? { publicUrl: process.env.PUBLIC_URL } : {}),
    ...(process.env.SEPTOWER_ACCESS_KEY ? { accessKey: process.env.SEPTOWER_ACCESS_KEY } : {}),
    // Entrar com Google: liga com client id + secret + segredo de sessao + (dominios ou admins). Listas separadas por virgula.
    ...(process.env.SEPTOWER_GOOGLE_CLIENT_ID && process.env.SEPTOWER_GOOGLE_CLIENT_SECRET && process.env.SEPTOWER_SESSION_SECRET
        && (process.env.SEPTOWER_GOOGLE_DOMAINS || process.env.SEPTOWER_ADMIN_EMAILS)
        ? { google: {
                clientId: process.env.SEPTOWER_GOOGLE_CLIENT_ID,
                clientSecret: process.env.SEPTOWER_GOOGLE_CLIENT_SECRET,
                sessionSecret: process.env.SEPTOWER_SESSION_SECRET,
                domains: (process.env.SEPTOWER_GOOGLE_DOMAINS ?? '').split(','),
                adminEmails: (process.env.SEPTOWER_ADMIN_EMAILS ?? '').split(','),
            } }
        : {}),
    ...(dev ? { devGoalHeight: Number(dev) } : {}),
    ...(seed === undefined ? {} : { matchSeed: Number(seed) }),
    // No Fly todo pedido passa pelo proxy, que poe o IP real em Fly-Client-IP (FLY_APP_NAME so existe la).
    ...(process.env.FLY_APP_NAME ? { clientIpHeader: 'fly-client-ip' } : {}),
    staticDirs: { arena: `${apps}arena/dist`, play: `${apps}controller/dist`, site: `${apps}site/dist` },
});
console.log(`septower: site ${server.url}/  arena ${server.url}/arena/  controle ${server.url}/play/  ws ${server.url.replace('http', 'ws')}/ws`);
if (!process.env.PUBLIC_URL)
    console.log('PUBLIC_URL ausente: o QR usa o primeiro IPv4 da LAN');
let stopping = false;
let forced = false;
const stop = (drainMs, force = false) => {
    // Segundo sinal durante o dreno: SIGINT (Ctrl-C) fecha na hora; SIGTERM repetido nao muda nada.
    if (stopping) {
        if (force && !forced) {
            forced = true;
            void server.close().then(() => process.exit(0));
        }
        return;
    }
    stopping = true;
    void (async () => {
        if (drainMs > 0 && server.liveMatches() > 0) {
            console.log(`septower: encerrando; esperando ${server.liveMatches()} partida(s) em curso (ate ${drainMs / 1000} s)`);
            const left = await server.drain(drainMs);
            console.log(left ? `septower: ${left} partida(s) ainda em curso no limite; fechando` : 'septower: partidas encerradas; fechando');
        }
        await server.close();
        process.exit(0);
    })();
};
process.on('SIGINT', () => stop(0, true));
process.on('SIGTERM', () => stop(drainSeconds * 1000));
