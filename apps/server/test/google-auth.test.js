// Entrar com Google + /admin/: id_token assinado (JWKS), PKCE, dominio (hd) e admins conferidos no servidor,
// sessao propria assinada e revogavel pela configuracao.
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { checkClaims, safeNext, SESSION_COOKIE } from '../src/google-auth.js';
import { ACCESS_COOKIE, JOIN_COOKIE, startServer } from '../src/server.js';
const KEY = 'chave-de-teste-123';
const CLIENT = 'cliente-teste.apps.googleusercontent.com';
const DOMAIN = 'time.example';
const ADMIN = 'dono@gmail.com';
const SECRET = 's'.repeat(40);
const dist = mkdtempSync(join(tmpdir(), 'septower-google-'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>ok</title>');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(claims, key = privateKey, header = { alg: 'RS256', kid: 'k1', typ: 'JWT' }) {
    const head = `${b64(header)}.${b64(claims)}`;
    return `${head}.${sign('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`;
}
/** Google falso: token endpoint (devolve o id_token da vez) e JWKS. */
let nextToken = '';
let tokenStatus = 200;
let lastBody = '';
let fake;
let fakeBase = '';
const servers = [];
beforeAll(async () => {
    fake = createServer((req, res) => {
        if (req.url === '/certs') {
            res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' }).end(JSON.stringify({ keys: [jwk] }));
            return;
        }
        let b = '';
        req.on('data', (d) => { b += d; });
        req.on('end', () => {
            lastBody = b;
            res.writeHead(tokenStatus, { 'content-type': 'application/json' })
                .end(JSON.stringify(tokenStatus === 200 ? { id_token: nextToken } : { error: 'invalid_grant' }));
        });
    });
    await new Promise((ok) => fake.listen(0, '127.0.0.1', () => ok()));
    fakeBase = `http://127.0.0.1:${fake.address().port}`;
});
afterAll(async () => {
    for (const s of servers)
        await s.close();
    await new Promise((ok) => fake.close(() => ok()));
});
const googleOpts = (extra = {}) => ({
    clientId: CLIENT, clientSecret: 'segredo', domains: [DOMAIN], adminEmails: [ADMIN], sessionSecret: SECRET,
    authUrl: 'https://auth.example/o', tokenUrl: `${fakeBase}/token`, jwksUrl: `${fakeBase}/certs`, ...extra,
});
async function boot(extra = {}) {
    const s = await startServer({
        port: 0, host: '127.0.0.1', publicUrl: 'https://sala.example', staticDirs: { arena: dist, play: dist }, matchSeed: 42,
        accessKey: KEY, google: googleOpts(), ...extra,
    });
    servers.push(s);
    return s;
}
function http(port, path, headers = {}, method = 'GET', body) {
    return new Promise((ok, ko) => {
        const req = request({ host: '127.0.0.1', port, path, headers, method }, (res) => {
            let b = '';
            res.on('data', (d) => { b += d; });
            res.on('end', () => ok({ status: res.statusCode ?? 0, headers: res.headers, body: b }));
        });
        req.on('error', ko);
        req.end(body);
    });
}
const get = (port, path, headers = {}) => http(port, path, headers);
const setCookies = (r) => r.headers['set-cookie'] ?? [];
const cookieNamed = (r, name) => setCookies(r).find((c) => c.startsWith(`${name}=`))?.split(';')[0];
/** Comeca o login como o navegador no host publico e devolve o que o Google receberia. */
async function start(port, next = '/play/?room=ABCD', headers = {}) {
    const r = await get(port, `/auth/google?next=${encodeURIComponent(next)}`, { host: 'sala.example', ...headers });
    expect(r.status).toBe(302);
    const loc = new URL(String(r.headers.location));
    return { r, loc, state: loc.searchParams.get('state'), nonce: loc.searchParams.get('nonce'), stateCookie: setCookies(r)[0].split(';')[0] };
}
const claims = (nonce, extra = {}) => ({
    iss: 'https://accounts.google.com', aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 300, iat: Math.floor(Date.now() / 1000), nonce,
    sub: '123', email: `ana@${DOMAIN}`, email_verified: true, hd: DOMAIN, ...extra,
});
/** Login completo; devolve a resposta do callback. */
async function login(port, extra = {}, next = '/play/?room=ABCD') {
    const s = await start(port, next);
    nextToken = jwt(claims(s.nonce, extra));
    return http(port, `/auth/google/callback?code=abc&state=${s.state}`, { cookie: s.stateCookie });
}
function wsTry(port, cookie) {
    return new Promise((ok) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, cookie ? { headers: { cookie } } : {});
        ws.on('open', () => { ws.close(); ok('open'); });
        ws.on('unexpected-response', (_req, res) => { ok(res.statusCode ?? 0); ws.terminate(); });
        ws.on('error', () => ok(-1));
    });
}
describe('entrar com Google', () => {
    it('pagina negada oferece o botao, sem nome de dominio', async () => {
        const s = await boot();
        const r = await get(s.port, '/play/?room=ABCD');
        expect(r.status).toBe(401);
        expect(r.body).toContain('/auth/google?next=%2Fplay%2F%3Froom%3DABCD');
        expect(r.body).not.toContain(DOMAIN);
        expect(r.body).toContain('Entrar com Google');
        expect(r.body).not.toMatch(/conta do trabalho|<script|style="/);
        expect(r.headers['content-security-policy']).toMatch(/default-src 'none'; style-src 'self'/);
    });
    it('pagina de acesso usa o molde do build do site; sem ele, cai no minimo', async () => {
        const site = mkdtempSync(join(tmpdir(), 'septower-site-'));
        writeFileSync(join(site, 'index.html'), '<!doctype html><title>landing</title>');
        writeFileSync(join(site, 'acesso.html'), '<!doctype html><title>__SEPTOWER_TITLE__</title><link rel="stylesheet" href="/site-assets/acesso.css"><main>__SEPTOWER_BODY__</main>');
        mkdirSync(join(site, 'site-assets'));
        writeFileSync(join(site, 'site-assets', 'acesso.css'), '.gate-card{}');
        const s = await boot({ staticDirs: { arena: dist, play: dist, site } });
        const r = await get(s.port, '/arena/');
        expect(r.status).toBe(401);
        expect(r.body).toContain('/site-assets/acesso.css');
        expect(r.body).toContain('<title>Entrar · septower</title>');
        expect(r.body).toContain('/auth/google?next=%2Farena%2F');
        // O CSS da pagina de acesso e publico (mesmo caminho dos assets da landing).
        const css = await get(s.port, '/site-assets/acesso.css');
        expect(css.status).toBe(200);
        expect(css.headers['content-type']).toMatch(/text\/css/);
        const plain = await get((await boot()).port, '/arena/');
        expect(plain.body).toContain('<main class="gate">');
    });
    it("dominio '*': qualquer conta Google verificada entra; sem '*' a regra antiga segue; tirar '*' corta a sessao", async () => {
        const any = await boot({ google: googleOpts({ domains: ['*'], adminEmails: [] }) });
        const gmail = await login(any.port, { hd: undefined, email: 'ana@gmail.com' });
        expect(gmail.status).toBe(302);
        const sess = cookieNamed(gmail, SESSION_COOKIE);
        expect((await get(any.port, '/arena/', { cookie: sess })).status).toBe(200);
        expect((await get(any.port, '/admin/', { cookie: sess })).status).toBe(403);
        expect((await login(any.port, { hd: 'qualquer.example', email: 'bia@qualquer.example' })).status).toBe(302);
        expect((await login(any.port, { hd: undefined, email: 'ana@gmail.com', email_verified: false })).status).toBe(403);
        // Com '*' o seletor do Google nao recebe dica de dominio.
        expect((await start(any.port)).loc.searchParams.has('hd')).toBe(false);
        // Mesmo segredo sem '*': a sessao de gmail que so entrava por ele cai na hora.
        const strict = await boot();
        expect((await get(strict.port, '/arena/', { cookie: sess })).status).toBe(401);
    });
    it("checkClaims com '*': membro sem hd; admin segue exigindo autoridade do Google", () => {
        const o = { clientId: CLIENT, nonce: 'n', domains: ['*'], admins: ['x@empresa.example', ADMIN], nowSec: 0 };
        expect(checkClaims({ ...claims('n'), email: 'ana@gmail.com', hd: undefined, iat: 0 }, o)).toEqual({ ok: true, email: 'ana@gmail.com', admin: false, hd: '' });
        expect(checkClaims({ ...claims('n'), email: ADMIN, hd: undefined, iat: 0 }, o)).toEqual({ ok: true, email: ADMIN, admin: true, hd: '' });
        // Email que o Google nao controla (sem hd do proprio dominio) nunca vira admin, so membro.
        expect(checkClaims({ ...claims('n'), email: 'x@empresa.example', hd: undefined, iat: 0 }, o)).toEqual({ ok: true, email: 'x@empresa.example', admin: false, hd: '' });
    });
    it('sem login Google configurado, tudo como antes', async () => {
        const s = await boot({ google: undefined });
        expect((await get(s.port, '/arena/')).body).not.toContain('/auth/google');
        expect((await get(s.port, '/auth/google')).status).toBe(401);
        expect((await get(s.port, '/admin/')).status).toBe(401);
        expect((await http(s.port, '/admin/rooms/ABCD/close', {}, 'POST')).status).toBe(405);
    });
    it('inicio: state, nonce, PKCE S256, redirect fixo, so openid email; cookie de estado curto', async () => {
        const s = await boot();
        const { r, loc } = await start(s.port);
        expect(loc.origin + loc.pathname).toBe('https://auth.example/o');
        expect(loc.searchParams.get('client_id')).toBe(CLIENT);
        expect(loc.searchParams.get('redirect_uri')).toBe('https://sala.example/auth/google/callback');
        expect(loc.searchParams.get('scope')).toBe('openid email');
        expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
        expect(loc.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
        // Admin de fora do dominio (gmail): sem dica hd, senao o seletor esconde a conta dele.
        expect(loc.searchParams.get('hd')).toBeNull();
        const set = setCookies(r)[0];
        expect(set).toMatch(/HttpOnly/);
        expect(set).toMatch(/Max-Age=600/);
        expect(set).toMatch(/Path=\/auth\/google\/callback/);
    });
    it('dica hd volta quando todos os admins sao do dominio', async () => {
        const s = await boot({ google: googleOpts({ adminEmails: [`chefe@${DOMAIN}`] }) });
        const { loc } = await start(s.port);
        expect(loc.searchParams.get('hd')).toBe(DOMAIN);
    });
    it('conta do dominio: sessao propria (nao a chave), volta para a sala e abre paginas e ws', async () => {
        const s = await boot();
        const st = await start(s.port);
        nextToken = jwt(claims(st.nonce));
        const r = await http(s.port, `/auth/google/callback?code=abc&state=${st.state}`, { cookie: st.stateCookie });
        expect(r.status).toBe(302);
        expect(r.headers.location).toBe('/play/?room=ABCD');
        expect(cookieNamed(r, ACCESS_COOKIE)).toBeUndefined();
        const sess = cookieNamed(r, SESSION_COOKIE);
        expect(sess).not.toContain(KEY);
        const full = setCookies(r).find((c) => c.startsWith(SESSION_COOKIE));
        expect(full).toMatch(/HttpOnly/);
        expect(full).toMatch(/SameSite=Lax/);
        expect(full).toMatch(/Max-Age=43200/);
        // PKCE: o verifier que vai ao token endpoint bate com o challenge mandado ao Google.
        const body = new URLSearchParams(lastBody);
        expect(body.get('client_secret')).toBe('segredo');
        expect(createHash('sha256').update(body.get('code_verifier')).digest('base64url')).toBe(st.loc.searchParams.get('code_challenge'));
        expect((await get(s.port, '/play/?room=ABCD', { cookie: sess })).status).toBe(200);
        expect(await wsTry(s.port, sess)).toBe('open');
        // Membro nao e admin.
        expect((await get(s.port, '/admin/', { cookie: sess })).status).toBe(403);
    });
    it('sessao adulterada, vencida ou de email tirado da configuracao nao abre nada', async () => {
        const s = await boot();
        const sess = cookieNamed(await login(s.port), SESSION_COOKIE);
        const [payload, sig] = sess.slice(SESSION_COOKIE.length + 1).split('.');
        const forged = b64({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), a: 1 });
        expect((await get(s.port, '/arena/', { cookie: `${SESSION_COOKIE}=${forged}.${sig}` })).status).toBe(401);
        expect(await wsTry(s.port, `${SESSION_COOKIE}=${forged}.${sig}`)).toBe(401);
        // Mesmo segredo, dominio removido: a sessao ja emitida cai.
        const s2 = await boot({ google: googleOpts({ domains: ['outro.example'] }) });
        expect((await get(s2.port, '/arena/', { cookie: sess })).status).toBe(401);
        // Workspace com email em dominio secundario: tirar o dominio principal (hd) tambem corta.
        const s4 = await boot({ google: googleOpts({ domains: [DOMAIN, 'alias.example'] }) });
        const alias = cookieNamed(await login(s4.port, { email: 'ana@alias.example' }), SESSION_COOKIE);
        expect((await get(s4.port, '/arena/', { cookie: alias })).status).toBe(200);
        const s5 = await boot({ google: googleOpts({ domains: ['alias.example'] }) });
        expect((await get(s5.port, '/arena/', { cookie: alias })).status).toBe(401);
        // Email na lista de admins que entrou so como membro (dominio secundario) nao ganha passe pela lista.
        const s6 = await boot({ google: googleOpts({ domains: [DOMAIN, 'alias.example'], adminEmails: ['bob@alias.example'] }) });
        const bob = cookieNamed(await login(s6.port, { email: 'bob@alias.example' }), SESSION_COOKIE);
        expect((await get(s6.port, '/admin/', { cookie: bob })).status).toBe(403);
        const s7 = await boot({ google: googleOpts({ domains: ['alias.example'], adminEmails: ['bob@alias.example'] }) });
        expect((await get(s7.port, '/arena/', { cookie: bob })).status).toBe(401);
        // Vencida.
        const s3 = await boot({ google: googleOpts({ sessionMaxAgeSec: -1 }) });
        const old = cookieNamed(await login(s3.port), SESSION_COOKIE);
        expect((await get(s3.port, '/arena/', { cookie: old })).status).toBe(401);
    });
    it.each([
        ['hd de outro dominio', { hd: 'outro.example', email: 'ana@outro.example' }],
        ['conta pessoal sem hd', { hd: undefined, email: 'ana@gmail.com' }],
        ['email nao verificado', { email_verified: false }],
        ['aud de outro cliente', { aud: 'outro-cliente' }],
        ['iss estranho', { iss: 'https://evil.example' }],
        ['token vencido', { exp: 1 }],
        ['iat no futuro', { iat: Math.floor(Date.now() / 1000) + 3600 }],
        ['email fora do hd', { email: 'ana@outro.example' }],
    ])('recusa: %s', async (_name, extra) => {
        const s = await boot();
        const r = await login(s.port, extra);
        expect(r.status).toBe(403);
        expect(cookieNamed(r, SESSION_COOKIE)).toBeUndefined();
    });
    it('recusa token com assinatura errada, kid desconhecido ou alg none', async () => {
        const s = await boot();
        for (const make of [
            (n) => jwt(claims(n), otherKey),
            (n) => jwt(claims(n), privateKey, { alg: 'RS256', kid: 'nao-existe' }),
            (n) => `${b64({ alg: 'none', kid: 'k1' })}.${b64(claims(n))}.`,
        ]) {
            const st = await start(s.port);
            nextToken = make(st.nonce);
            const r = await http(s.port, `/auth/google/callback?code=abc&state=${st.state}`, { cookie: st.stateCookie });
            expect(r.status).toBe(502);
            expect(cookieNamed(r, SESSION_COOKIE)).toBeUndefined();
        }
    });
    it('recusa nonce trocado, state trocado ou sem cookie de estado', async () => {
        const s = await boot();
        const a = await start(s.port);
        nextToken = jwt(claims('outro-nonce'));
        expect((await http(s.port, `/auth/google/callback?code=abc&state=${a.state}`, { cookie: a.stateCookie })).status).toBe(403);
        const b = await start(s.port);
        nextToken = jwt(claims(b.nonce));
        expect((await http(s.port, '/auth/google/callback?code=abc&state=errado', { cookie: b.stateCookie })).status).toBe(400);
        expect((await http(s.port, `/auth/google/callback?code=abc&state=${b.state}`)).status).toBe(400);
    });
    it('token endpoint com erro ou fora do ar: 502, sem sessao', async () => {
        const s = await boot();
        tokenStatus = 400;
        try {
            const r = await login(s.port);
            expect(r.status).toBe(502);
            expect(cookieNamed(r, SESSION_COOKIE)).toBeUndefined();
        }
        finally {
            tokenStatus = 200;
        }
        const down = await boot({ google: googleOpts({ tokenUrl: 'http://127.0.0.1:1/token' }) });
        expect((await login(down.port)).status).toBe(502);
    });
    it('usuario cancelou no Google (sem code): 403, e tentar de novo leva de volta a sala', async () => {
        const s = await boot();
        const { state, stateCookie } = await start(s.port);
        const r = await http(s.port, `/auth/google/callback?error=access_denied&state=${state}`, { cookie: stateCookie });
        expect(r.status).toBe(403);
        expect(r.body).toContain('/auth/google?next=%2Fplay%2F%3Froom%3DABCD');
    });
    it('login comecado fora do host de PUBLIC_URL vai para ele antes do Google', async () => {
        const s = await boot();
        const r = await get(s.port, '/auth/google?next=%2Fplay%2F%3Froom%3DABCD');
        expect(r.status).toBe(302);
        expect(r.headers.location).toBe('https://sala.example/auth/google?canon=1&next=%2Fplay%2F%3Froom%3DABCD');
        expect(setCookies(r)).toEqual([]);
        // Proxy que reescreve o Host: na volta segue para o Google, sem loop.
        const again = await get(s.port, '/auth/google?canon=1&next=%2F');
        expect(String(again.headers.location)).toMatch(/^https:\/\/auth\.example\/o\?/);
    });
    it('atras de HTTPS os cookies saem Secure; HEAD nao gasta o codigo; sair apaga a sessao', async () => {
        const s = await boot();
        const https = { 'x-forwarded-proto': 'https' };
        const st = await start(s.port, '/', https);
        expect(setCookies(st.r)[0]).toMatch(/; Secure/);
        nextToken = jwt(claims(st.nonce));
        const r = await http(s.port, `/auth/google/callback?code=abc&state=${st.state}`, { cookie: st.stateCookie, ...https });
        expect(r.status).toBe(302);
        for (const c of setCookies(r))
            expect(c).toMatch(/; Secure/);
        expect((await http(s.port, '/auth/google/callback?code=x&state=y', {}, 'HEAD')).status).toBe(405);
    });
    it('next fora do site vira /', async () => {
        expect(safeNext('//evil.example/x')).toBe('/');
        expect(safeNext('/\\evil.example')).toBe('/');
        expect(safeNext('https://evil.example')).toBe('/');
        expect(safeNext('/\u0001')).toBe('/');
        expect(safeNext('/a b')).toBe('/');
        expect(safeNext('/play/?room=ABCD')).toBe('/play/?room=ABCD');
        const s = await boot();
        expect((await login(s.port, {}, '//evil.example')).headers.location).toBe('/');
    });
    it('configuracao incompleta nao sobe', async () => {
        const base = { port: 0, host: '127.0.0.1', staticDirs: { arena: dist, play: dist } };
        await expect(startServer({ ...base, publicUrl: 'https://x', google: googleOpts() })).rejects.toThrow(/accessKey/);
        await expect(startServer({ ...base, accessKey: KEY, google: googleOpts() })).rejects.toThrow(/publicUrl/);
        await expect(startServer({ ...base, accessKey: KEY, publicUrl: 'https://x', google: googleOpts({ domains: [' '], adminEmails: [] }) })).rejects.toThrow(/dominio/);
        await expect(startServer({ ...base, accessKey: KEY, publicUrl: 'https://x', google: googleOpts({ sessionSecret: 'curto' }) })).rejects.toThrow(/32/);
    });
    it('checkClaims: aud em lista exige azp; dominio secundario listado passa', () => {
        const o = { clientId: CLIENT, nonce: 'n', domains: [DOMAIN, 'alias.example'], admins: [], nowSec: 0 };
        expect(checkClaims({ ...claims('n'), aud: ['x', CLIENT], azp: CLIENT, email_verified: 'true', iat: 0 }, o)).toEqual({ ok: true, email: `ana@${DOMAIN}`, admin: false, hd: DOMAIN });
        expect(checkClaims({ ...claims('n'), aud: ['x', CLIENT], iat: 0 }, o).ok).toBe(false);
        expect(checkClaims({ ...claims('n'), email: 'ana@alias.example', iat: 0 }, o).ok).toBe(true);
        expect(checkClaims({ ...claims('n'), email: 'ana@fora.example', iat: 0 }, o).ok).toBe(false);
        // Admin com email de dominio que o Google nao controla (sem hd) e recusado.
        expect(checkClaims({ ...claims('n'), email: 'x@empresa.example', hd: undefined, iat: 0 }, { ...o, admins: ['x@empresa.example'] }).ok).toBe(false);
        // Admin em dominio secundario do Workspace listado: nao vira admin, mas entra como membro.
        expect(checkClaims({ ...claims('n'), email: 'x@alias.example', iat: 0 }, { ...o, admins: ['x@alias.example'] })).toEqual({ ok: true, email: 'x@alias.example', admin: false, hd: DOMAIN });
    });
});
describe('/admin/', () => {
    it('sem sessao manda logar; admin gmail ve convite e salas e tambem joga', async () => {
        const s = await boot();
        const anon = await get(s.port, '/admin/');
        expect(anon.status).toBe(302);
        expect(anon.headers.location).toBe('/auth/google?next=%2Fadmin%2F');
        const r = await login(s.port, { email: ADMIN, hd: undefined }, '/admin/');
        expect(r.headers.location).toBe('/admin/');
        const sess = cookieNamed(r, SESSION_COOKIE);
        const page = await get(s.port, '/admin/', { cookie: sess });
        expect(page.status).toBe(200);
        expect(page.body).toContain(ADMIN);
        expect(page.body).toContain(`https://sala.example/play/?k=${KEY}`);
        expect(page.body).toContain('Nenhuma sala viva');
        expect((await get(s.port, '/arena/', { cookie: sess })).status).toBe(200);
    });
    it('#78: watch recusado pelo convite nao conta como palpite (nem fecha o socket, nem bloqueia o IP)', async () => {
        const s = await boot({ guessFailsPerIp: 2 });
        const sess = cookieNamed(await login(s.port, { email: ADMIN, hd: undefined }), SESSION_COOKIE);
        const arena = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: sess } });
        const msgs = [];
        arena.on('message', (d) => msgs.push(JSON.parse(d.toString())));
        await new Promise((ok) => arena.on('open', () => ok()));
        arena.send(JSON.stringify({ t: 'create' }));
        for (let i = 0; i < 50 && !msgs.some((m) => m.t === 'room'); i++)
            await new Promise((ok) => setTimeout(ok, 20));
        const state = msgs.find((m) => m.t === 'room').state;
        const jt = new URL(state.joinUrl).searchParams.get('j');
        const jc = cookieNamed(await get(s.port, `/play/?j=${jt}&room=${state.code}`), JOIN_COOKIE);
        const phone = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: jc } });
        const got = [];
        let closed = null;
        phone.on('message', (d) => got.push(JSON.parse(d.toString())));
        phone.on('close', (c) => { closed = c; });
        await new Promise((ok) => phone.on('open', () => ok()));
        for (let i = 0; i < 6; i++)
            phone.send(JSON.stringify({ t: 'watch', room: state.code }));
        phone.send(JSON.stringify({ t: 'join', room: state.code, name: 'Ana' }));
        for (let i = 0; i < 100 && !got.some((m) => m.t === 'seat') && closed === null; i++)
            await new Promise((ok) => setTimeout(ok, 20));
        expect(closed).toBeNull();
        expect(got.some((m) => m.t === 'seat')).toBe(true);
    });
    it('fecha sala so com token anti-CSRF, sessao admin e Origin do proprio site', async () => {
        const s = await boot();
        const sess = cookieNamed(await login(s.port, { email: ADMIN, hd: undefined }), SESSION_COOKIE);
        const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: sess } });
        await new Promise((ok) => ws.on('open', () => ok()));
        ws.send(JSON.stringify({ t: 'create' }));
        for (let i = 0; i < 50 && s.stats().rooms === 0; i++)
            await new Promise((ok) => setTimeout(ok, 20));
        expect(s.stats().rooms).toBe(1);
        const page = await get(s.port, '/admin/', { cookie: sess });
        const action = /action="(\/admin\/rooms\/[A-Z]+\/close)"/.exec(page.body)[1];
        const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)[1];
        const post = (body, headers = {}) => http(s.port, action, { cookie: sess, 'content-type': 'application/x-www-form-urlencoded', ...headers }, 'POST', body);
        expect((await post('csrf=errado')).status).toBe(403);
        expect((await post(`csrf=${csrf}`, { origin: 'https://evil.example' })).status).toBe(403);
        expect((await http(s.port, action, {}, 'POST', `csrf=${csrf}`)).status).toBe(401);
        expect(s.stats().rooms).toBe(1);
        const closed = new Promise((ok) => ws.on('close', (c) => ok(c)));
        // Sem marcar a caixa de confirmacao: volta sem fechar.
        expect((await post(`csrf=${csrf}`, { origin: 'https://sala.example' })).status).toBe(303);
        expect(s.stats().rooms).toBe(1);
        // Token de outra sessao admin nao vale nesta.
        const other = cookieNamed(await login(s.port, { email: ADMIN, hd: undefined }), SESSION_COOKIE);
        const otherCsrf = /name="csrf" value="([^"]+)"/.exec((await get(s.port, '/admin/', { cookie: other })).body)[1];
        expect(otherCsrf).not.toBe(csrf);
        expect((await post(`csrf=${otherCsrf}&confirm=yes`)).status).toBe(403);
        const r = await post(`csrf=${csrf}&confirm=yes`, { origin: 'https://sala.example' });
        expect(r.status).toBe(303);
        expect(await closed).toBe(4000);
        expect(s.stats().rooms).toBe(0);
    });
    it('paginas de acesso e admin saem com CSP, sem moldura e com HSTS atras de HTTPS', async () => {
        const s = await boot();
        const denied = await get(s.port, '/arena/', { 'x-forwarded-proto': 'https' });
        expect(denied.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
        expect(denied.headers['x-frame-options']).toBe('DENY');
        expect(denied.headers['strict-transport-security']).toBe('max-age=31536000');
        const sess = cookieNamed(await login(s.port, { email: ADMIN, hd: undefined }), SESSION_COOKIE);
        const page = await get(s.port, '/admin/', { cookie: sess });
        expect(page.headers['content-security-policy']).toMatch(/default-src 'none'/);
        expect(page.body).not.toMatch(/onsubmit|<script/);
        // Cookie de sessao com prefixo __Host-: Secure e Path=/ sempre que PUBLIC_URL e https.
        expect(SESSION_COOKIE.startsWith('__Host-')).toBe(true);
    });
    it('admin do proprio Workspace entra; email tirado da lista de admins perde /admin/ mas segue membro', async () => {
        const boss = `chefe@${DOMAIN}`;
        const s = await boot({ google: googleOpts({ adminEmails: [ADMIN, boss] }) });
        const sess = cookieNamed(await login(s.port, { email: boss }), SESSION_COOKIE);
        expect((await get(s.port, '/admin/', { cookie: sess })).status).toBe(200);
        const s2 = await boot({ google: googleOpts({ adminEmails: [ADMIN] }) });
        expect((await get(s2.port, '/admin/', { cookie: sess })).status).toBe(403);
        expect((await get(s2.port, '/arena/', { cookie: sess })).status).toBe(200);
    });
    it('sair: so POST com token anti-CSRF; apaga sessao e chave do link', async () => {
        const s = await boot();
        const sess = cookieNamed(await login(s.port, { email: ADMIN, hd: undefined }), SESSION_COOKIE);
        const csrf = /name="csrf" value="([^"]+)"/.exec((await get(s.port, '/admin/', { cookie: sess })).body)[1];
        // GET mostra a confirmacao com o email e o formulario; so o POST sai.
        const confirm = await get(s.port, '/auth/logout', { cookie: sess });
        expect(confirm.status).toBe(200);
        expect(confirm.body).toContain(ADMIN);
        expect(confirm.body).toMatch(/<form method="post" action="\/auth\/logout"><input type="hidden" name="csrf" value="[^"]+">/);
        expect(confirm.headers['content-security-policy']).toMatch(/form-action 'self'/);
        expect(setCookies(confirm)).toEqual([]);
        const form = { cookie: sess, 'content-type': 'application/x-www-form-urlencoded' };
        expect((await http(s.port, '/auth/logout', form, 'POST', 'csrf=errado')).status).toBe(403);
        const out = await http(s.port, '/auth/logout', form, 'POST', `csrf=${csrf}`);
        expect(out.status).toBe(302);
        expect(setCookies(out).map((c) => c.split('=')[0])).toEqual([SESSION_COOKIE, ACCESS_COOKIE, JOIN_COOKIE]);
        expect(setCookies(out)[0]).toMatch(/Max-Age=0/);
    });
    it('membro sai pelo formulario da confirmacao; cancelar volta para a tela de origem', async () => {
        const s = await boot();
        const sess = cookieNamed(await login(s.port), SESSION_COOKIE);
        const confirm = await get(s.port, `/auth/logout?back=${encodeURIComponent('/play/?room=ABCD')}`, { cookie: sess });
        expect(confirm.body).toContain('href="/play/?room=ABCD"');
        // back fora do site vira '/'.
        expect((await get(s.port, '/auth/logout?back=//evil.example', { cookie: sess })).body).not.toContain('evil.example');
        const csrf = /name="csrf" value="([^"]+)"/.exec(confirm.body)[1];
        const out = await http(s.port, '/auth/logout', { cookie: sess, 'content-type': 'application/x-www-form-urlencoded' }, 'POST', `csrf=${csrf}`);
        expect(out.status).toBe(302);
        expect(setCookies(out)[0]).toMatch(new RegExp(`^${SESSION_COOKIE}=;.*Max-Age=0`));
        const head = await http(s.port, '/auth/logout', {}, 'HEAD');
        expect(head.status).toBe(405);
        expect(head.headers.allow).toBe('GET, POST');
    });
    it('sair sem conta conectada: pagina sem formulario; /auth/me diz quem esta conectado', async () => {
        const s = await boot();
        const none = await get(s.port, '/auth/logout');
        expect(none.status).toBe(200);
        expect(none.body).toContain('Nenhuma conta conectada');
        expect(none.body).not.toContain('<form');
        const anon = await get(s.port, '/auth/me');
        expect(anon.status).toBe(204);
        expect(anon.headers['cache-control']).toBe('no-store');
        const sess = cookieNamed(await login(s.port), SESSION_COOKIE);
        const me = await get(s.port, '/auth/me', { cookie: sess });
        expect(me.status).toBe(200);
        expect(JSON.parse(me.body)).toEqual({ email: `ana@${DOMAIN}` });
        expect(me.headers['access-control-allow-origin']).toBeUndefined();
        // A chave do link sozinha nao e conta Google.
        expect((await get(s.port, '/auth/me', { cookie: `${ACCESS_COOKIE}=${KEY}` })).status).toBe(204);
        expect((await get((await boot({ google: undefined })).port, '/auth/me')).status).toBe(204);
    });
    it('ws aberto cai quando a sessao vence; socket com a chave segue aberto', async () => {
        const s = await boot({ roomIdleMs: 400, google: googleOpts({ sessionMaxAgeSec: 1 }) });
        const sess = cookieNamed(await login(s.port), SESSION_COOKIE);
        const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: sess } });
        const keyed = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: `${ACCESS_COOKIE}=${KEY}` } });
        await Promise.all([ws, keyed].map((w) => new Promise((ok) => w.on('open', () => ok()))));
        expect(await new Promise((ok) => ws.on('close', (c) => ok(c)))).toBe(4003);
        await new Promise((ok) => setTimeout(ok, 300));
        expect(keyed.readyState).toBe(WebSocket.OPEN);
        keyed.close();
    });
    it('QR da sala leva convite so daquela sala, nunca a chave; convite morre com a sala', async () => {
        const s = await boot();
        const sess = cookieNamed(await login(s.port), SESSION_COOKIE);
        const arena = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: sess } });
        const msgs = [];
        arena.on('message', (d) => msgs.push(JSON.parse(d.toString())));
        await new Promise((ok) => arena.on('open', () => ok()));
        arena.send(JSON.stringify({ t: 'create' }));
        for (let i = 0; i < 50 && !msgs.some((m) => m.t === 'room'); i++)
            await new Promise((ok) => setTimeout(ok, 20));
        const state = msgs.find((m) => m.t === 'room').state;
        const join = new URL(state.joinUrl);
        expect(state.joinUrl).not.toContain(KEY);
        const jt = join.searchParams.get('j');
        expect(jt).toMatch(/^[\w-]{24}$/);
        // Celular sem nada: o convite vira cookie e abre so o controle.
        const r = await get(s.port, `/play/?j=${jt}&room=${state.code}`);
        expect(r.status).toBe(302);
        expect(r.headers.location).toBe(`/play/?room=${state.code}`);
        const jc = cookieNamed(r, JOIN_COOKIE);
        expect((await get(s.port, `/play/?room=${state.code}`, { cookie: jc })).status).toBe(200);
        expect((await get(s.port, '/arena/', { cookie: jc })).status).toBe(401);
        // No ws: so a propria sala; nao cria sala.
        const phone = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: jc } });
        const got = [];
        phone.on('message', (d) => got.push(JSON.parse(d.toString())));
        await new Promise((ok) => phone.on('open', () => ok()));
        phone.send(JSON.stringify({ t: 'create' }));
        phone.send(JSON.stringify({ t: 'watch', room: state.code }));
        phone.send(JSON.stringify({ t: 'join', room: state.code, name: 'Ana' }));
        for (let i = 0; i < 50 && !got.some((m) => m.t === 'seat'); i++)
            await new Promise((ok) => setTimeout(ok, 20));
        expect(got.filter((m) => m.t === 'error').map((m) => m.code)).toEqual(['no_room', 'no_room']);
        expect(got.some((m) => m.t === 'seat')).toBe(true);
        // Segunda sala: o convite da primeira nao retoma vaga nela.
        const arena2 = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: sess } });
        const msgs2 = [];
        arena2.on('message', (d) => msgs2.push(JSON.parse(d.toString())));
        await new Promise((ok) => arena2.on('open', () => ok()));
        arena2.send(JSON.stringify({ t: 'create' }));
        for (let i = 0; i < 50 && !msgs2.some((m) => m.t === 'room'); i++)
            await new Promise((ok) => setTimeout(ok, 20));
        const code2 = msgs2.find((m) => m.t === 'room').state.code;
        const other = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: sess } });
        const oGot = [];
        other.on('message', (d) => oGot.push(JSON.parse(d.toString())));
        await new Promise((ok) => other.on('open', () => ok()));
        other.send(JSON.stringify({ t: 'join', room: code2, name: 'Bia' }));
        for (let i = 0; i < 50 && !oGot.some((m) => m.t === 'seat'); i++)
            await new Promise((ok) => setTimeout(ok, 20));
        const seat2 = oGot.find((m) => m.t === 'seat').seatToken;
        const phoneB = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: jc } });
        const bGot = [];
        phoneB.on('message', (d) => bGot.push(JSON.parse(d.toString())));
        await new Promise((ok) => phoneB.on('open', () => ok()));
        phoneB.send(JSON.stringify({ t: 'resume', seatToken: seat2 }));
        for (let i = 0; i < 50 && !bGot.length; i++)
            await new Promise((ok) => setTimeout(ok, 20));
        expect(bGot[0]).toEqual({ t: 'error', code: 'bad_token' });
        // Admin fecha a sala: o convite deixa de abrir o controle e o socket que so tinha o convite cai na hora.
        const bClosed = new Promise((ok) => phoneB.on('close', (c) => ok(c)));
        const admin = cookieNamed(await login(s.port, { email: ADMIN, hd: undefined }), SESSION_COOKIE);
        const page = await get(s.port, '/admin/', { cookie: admin });
        const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)[1];
        const closed = await http(s.port, `/admin/rooms/${state.code}/close`, { cookie: admin, 'content-type': 'application/x-www-form-urlencoded' }, 'POST', `csrf=${csrf}&confirm=yes`);
        expect(closed.status).toBe(303);
        expect(await bClosed).toBe(4003);
        expect((await get(s.port, '/play/', { cookie: jc })).status).toBe(401);
        expect(await wsTry(s.port, jc)).toBe(401);
        for (const w of [arena, arena2, phone, other])
            w.terminate();
    });
    it('dois convites: a vaga da primeira sala segue retomavel; sessao vencida na sala do convite nao derruba', async () => {
        const s = await boot({ roomIdleMs: 400, google: googleOpts({ sessionMaxAgeSec: 2 }) });
        const sess = cookieNamed(await login(s.port), SESSION_COOKIE);
        async function room() {
            const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: sess } });
            const got = [];
            ws.on('message', (d) => got.push(JSON.parse(d.toString())));
            await new Promise((ok) => ws.on('open', () => ok()));
            ws.send(JSON.stringify({ t: 'create' }));
            for (let i = 0; i < 50 && !got.some((m) => m.t === 'room'); i++)
                await new Promise((ok) => setTimeout(ok, 20));
            const st = got.find((m) => m.t === 'room').state;
            return { code: st.code, jt: new URL(st.joinUrl).searchParams.get('j'), ws };
        }
        const a = await room();
        const b = await room();
        const ca = cookieNamed(await get(s.port, `/play/?j=${a.jt}`), JOIN_COOKIE);
        const both = cookieNamed(await get(s.port, `/play/?j=${b.jt}`, { cookie: ca }), JOIN_COOKIE);
        expect(both).toBe(`${JOIN_COOKIE}=${b.jt}.${a.jt}`);
        // Celular entra na sala A com o cookie que ja tem os dois convites, cai e retoma.
        const join = async (cookie, msg) => {
            const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie } });
            const got = [];
            ws.on('message', (d) => got.push(JSON.parse(d.toString())));
            await new Promise((ok) => ws.on('open', () => ok()));
            ws.send(JSON.stringify(msg));
            for (let i = 0; i < 50 && !got.some((m) => m.t === 'seat' || m.t === 'error'); i++)
                await new Promise((ok) => setTimeout(ok, 20));
            return { ws, got };
        };
        const first = await join(both, { t: 'join', room: a.code, name: 'Ana' });
        const seatToken = first.got.find((m) => m.t === 'seat').seatToken;
        first.ws.terminate();
        const again = await join(both, { t: 'resume', seatToken });
        expect(again.got.some((m) => m.t === 'seat')).toBe(true);
        again.ws.terminate();
        // Logado pelo Google e com o convite da sala A: a sessao vence, o socket na sala A segue (rebaixado ao convite).
        const mixed = await join(`${sess}; ${both}`, { t: 'join', room: a.code, name: 'Bia' });
        expect(mixed.got.some((m) => m.t === 'seat')).toBe(true);
        // TV da sala A com o convite de A no cookie: ao vencer a sessao nao vira convidado, cai.
        const tv = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { cookie: `${sess}; ${both}` } });
        await new Promise((ok) => tv.on('open', () => ok()));
        tv.send(JSON.stringify({ t: 'watch', room: a.code }));
        let code = 0;
        mixed.ws.on('close', (c) => { code = c; });
        // (A sala B, vazia, expira sozinha antes; a A segue viva porque tem jogador.)
        const closes = [a.ws, tv].map((w) => new Promise((ok) => w.on('close', (c) => ok(c))));
        // Sessao vence: a TV so com sessao e a TV com convite caem com 4003; o jogador com convite da sala segue.
        expect(await Promise.all(closes)).toEqual([4003, 4003]);
        expect(code).toBe(0);
        expect(mixed.ws.readyState).toBe(WebSocket.OPEN);
        for (const w of [b.ws, mixed.ws])
            w.terminate();
    });
    it('sair funciona com a sessao ja vencida', async () => {
        const s = await boot({ google: googleOpts({ sessionMaxAgeSec: 1 }) });
        const sess = cookieNamed(await login(s.port, { email: ADMIN, hd: undefined }), SESSION_COOKIE);
        const csrf = /name="csrf" value="([^"]+)"/.exec((await get(s.port, '/admin/', { cookie: sess })).body)[1];
        await new Promise((ok) => setTimeout(ok, 1100));
        expect((await get(s.port, '/admin/', { cookie: sess })).status).toBe(302);
        const form = { cookie: sess, 'content-type': 'application/x-www-form-urlencoded' };
        const out = await http(s.port, '/auth/logout', form, 'POST', `csrf=${csrf}`);
        expect(out.status).toBe(302);
        expect(setCookies(out).map((c) => c.split('=')[0])).toEqual([SESSION_COOKIE, ACCESS_COOKIE, JOIN_COOKIE]);
    });
    it('membro do dominio nao fecha sala', async () => {
        const s = await boot();
        const sess = cookieNamed(await login(s.port), SESSION_COOKIE);
        expect((await http(s.port, '/admin/rooms/ABCD/close', { cookie: sess }, 'POST', 'csrf=x')).status).toBe(403);
    });
});
