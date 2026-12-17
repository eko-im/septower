import { startServer } from './server.js';
const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT deve ser uma porta TCP de 1 a 65535.');
const server = await startServer(port);
console.log(`Arena: http://localhost:${server.port}/`);
for (const url of server.urls)
    console.log(`Controles (abra nos dois celulares): ${url}`);
if (!server.urls.length)
    console.warn('Nenhum endereço IPv4 de rede encontrado. Conecte ao Wi-Fi e reinicie.');
let stopping = false;
const stop = () => { if (!stopping) {
    stopping = true;
    void server.close();
} };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
