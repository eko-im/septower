// Chave de acesso do time (#33, LGPD): sem a chave so a landing publica abre (sem nomes); jogo, controle e /ws ficam fechados.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { ACCESS_COOKIE, startServer } from '../src/server.js';
const KEY = 'chave-de-teste-123';
const dist = mkdtempSync(join(tmpdir(), 'septower-gate-'));
const site = mkdtempSync(join(tmpdir(), 'septower-site-'));
mkdirSync(join(site, 'site-assets'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Tavio Zeno</title>');
writeFileSync(join(site, 'index.html'), '<!doctype html><title>septower</title><main>landing pública</main>');
writeFileSync(join(site, 'site-assets', 'site.css'), 'body{}');
const opts = (extra = {}) => ({ port: 0, host: '127.0.0.1', publicUrl: 'https://sala.example', staticDirs: { arena: dist, play: dist, site }, matchSeed: 42, ...extra });
const servers = [];
async function boot(extra = {}) {
    const s = await startServer(opts(extra));
    servers.push(s);
    return s;
}
afterAll(async () => { for (const s of servers)
    await s.close(); });
function get(port, path, headers = {}) {
    return new Promise((ok, ko) => {
        const req = request({ host: '127.0.0.1', port, path, headers }, (res) => {
            let body = '';
            res.on('data', (d) => { body += d; });
            res.on('end', () => ok({ status: res.statusCode ?? 0, headers: res.headers, body }));
        });
        req.on('error', ko);
        req.end();
    });
}
/** Abre o /ws e diz se o servidor aceitou ('open') ou recusou com o status HTTP. */
function wsTry(port, cookie) {
    return new Promise((ok) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, cookie ? { headers: { cookie } } : {});
        ws.on('open', () => { ws.close(); ok('open'); });
        ws.on('unexpected-response', (_req, res) => { ok(res.statusCode ?? 0); ws.terminate(); });
        ws.on('error', () => ok(-1));
    });
}
const cookieOf = (r) => String(r.headers['set-cookie']?.[0] ?? '').split(';')[0];
describe('chave de acesso (SEPTOWER_ACCESS_KEY)', () => {
    it('sem chave: 401 neutro nas paginas do jogo, sem nomes', async () => {
        const s = await boot({ accessKey: KEY });
        for (const p of ['/arena/', '/play/', '/play/?room=ABCD', '/arena/index.html', '/nada']) {
            const r = await get(s.port, p);
            expect(r.status, p).toBe(401);
            expect(r.body).not.toMatch(/Tavio|Zeno/);
            // Quem chega sem chave precisa ler que o site responde, nao que caiu.
            expect(r.body, p).toMatch(/está no ar/);
            expect(r.headers['x-robots-tag']).toBe('noindex, nofollow');
        }
        expect((await get(s.port, '/arena/?k=errada')).status).toBe(401);
        expect((await get(s.port, '/arena/', { cookie: `${ACCESS_COOKIE}=errada` })).status).toBe(401);
    });
    it('landing publica: / e /site-assets/ abrem sem chave, sem cookie e com CSP; o jogo segue fechado', async () => {
        const s = await boot({ accessKey: KEY });
        for (const p of ['/', '/index.html', '/site-assets/site.css']) {
            const r = await get(s.port, p);
            expect(r.status, p).toBe(200);
            expect(r.headers['set-cookie'], p).toBeUndefined();
            expect(String(r.headers['content-security-policy']), p).toMatch(/connect-src 'none'/);
            expect(r.headers['x-frame-options'], p).toBe('DENY');
            expect(r.headers['x-robots-tag'], p).toBe('noindex, nofollow');
        }
        expect((await get(s.port, '/')).body).not.toMatch(/Tavio|Zeno/);
        for (const p of ['/site-assets/../arena/', '/site-assets/%2e%2e/arena/index.html', '/index.html/../arena/']) {
            expect((await get(s.port, p)).status, p).not.toBe(200);
        }
        expect(await wsTry(s.port)).toBe(401);
    });
    it('?k= certo vira cookie HttpOnly SameSite=Lax e o cookie basta', async () => {
        const s = await boot({ accessKey: KEY });
        const r = await get(s.port, `/play/?k=${KEY}&room=ABCD`);
        expect(r.status).toBe(302);
        expect(r.headers.location).toBe('/play/?room=ABCD');
        const set = String(r.headers['set-cookie'][0]);
        expect(set).toMatch(/HttpOnly/);
        expect(set).toMatch(/SameSite=Lax/);
        expect(set).not.toMatch(/Secure/);
        const page = await get(s.port, '/play/?room=ABCD', { cookie: cookieOf(r) });
        expect(page.status).toBe(200);
        expect(page.body).toContain('<title>');
        const https = await get(s.port, `/arena/?k=${KEY}`, { 'x-forwarded-proto': 'https' });
        expect(String(https.headers['set-cookie'][0])).toMatch(/; Secure/);
    });
    it('ws recusado sem cookie, aceito com cookie', async () => {
        const s = await boot({ accessKey: KEY });
        expect(await wsTry(s.port)).toBe(401);
        expect(await wsTry(s.port, `${ACCESS_COOKIE}=errada`)).toBe(401);
        const r = await get(s.port, `/arena/?k=${KEY}`);
        expect(await wsTry(s.port, cookieOf(r))).toBe('open');
    });
    it('o link do QR leva a chave', async () => {
        const s = await boot({ accessKey: KEY });
        const cookie = cookieOf(await get(s.port, `/arena/?k=${KEY}`));
        const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie } });
        const url = await new Promise((ok) => {
            ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.t === 'room') {
                ws.close();
                ok(m.state.joinUrl);
            } });
            ws.on('open', () => ws.send(JSON.stringify({ t: 'create' })));
        });
        expect(url).toMatch(new RegExp(`^https://sala\\.example/play/\\?k=${KEY}&room=[A-Z]{4}$`));
    });
    it('redirect do ?k= nunca sai do site', async () => {
        const s = await boot({ accessKey: KEY });
        for (const p of [`//evil.example/?k=${KEY}`, `/\\evil.example/?k=${KEY}`, `//evil.example?k=${KEY}&room=AB`]) {
            const loc = String((await get(s.port, p)).headers.location);
            expect(loc, p).toMatch(/^\/(?![/\\])/);
        }
    });
    it('sem chave: HEAD, barra final, ../ e %2e nao passam', async () => {
        const s = await boot({ accessKey: KEY });
        for (const p of ['/arena', '/play', '/arena/../play/', '/arena/%2e%2e/play/', '/%61rena/', '/healthz/../arena/', '/robots.txt/../arena/']) {
            expect((await get(s.port, p)).status, p).toBe(401);
        }
        const head = await new Promise((ok, ko) => {
            const req = request({ host: '127.0.0.1', port: s.port, path: '/arena/', method: 'HEAD' }, (res) => { res.resume(); ok(res.statusCode ?? 0); });
            req.on('error', ko);
            req.end();
        });
        expect(head).toBe(401);
    });
    it('/healthz, /healthz/matches e /robots.txt continuam abertos', async () => {
        const s = await boot({ accessKey: KEY });
        expect((await get(s.port, '/healthz')).status).toBe(200);
        // #77: o deploy le esta rota sem a chave; 401 aqui faria o gate tratar a producao como versao anterior.
        expect((await get(s.port, '/healthz/matches')).status).toBe(200);
        expect((await get(s.port, '/robots.txt')).status).toBe(200);
    });
    it('sem a env: comportamento igual ao de hoje', async () => {
        const s = await boot();
        expect((await get(s.port, '/arena/')).status).toBe(200);
        expect((await get(s.port, '/play/?k=qualquer')).status).toBe(200);
        expect(await wsTry(s.port)).toBe('open');
    });
});
