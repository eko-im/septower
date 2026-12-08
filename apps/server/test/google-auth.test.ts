// Entrar com Google: so contas de dominio Workspace permitido (claim hd checado no servidor) ganham o cookie.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkClaims, safeNext } from '../src/google-auth.js';
import { ACCESS_COOKIE, startServer, type SeptowerServer, type ServerOptions } from '../src/server.js';

const KEY = 'chave-de-teste-123';
const CLIENT = 'cliente-teste.apps.googleusercontent.com';
const DOMAIN = 'time.example';
const dist = mkdtempSync(join(tmpdir(), 'septower-google-'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>ok</title>');

/** Token endpoint falso: devolve o id_token com os claims da vez; guarda o ultimo corpo recebido. */
let nextClaims: Record<string, unknown> = {};
let tokenStatus = 200;
let lastBody = '';
let tokenServer: Server;
let tokenUrl = '';
const servers: SeptowerServer[] = [];
beforeAll(async () => {
  tokenServer = createServer((req, res) => {
    let b = '';
    req.on('data', (d) => { b += d; });
    req.on('end', () => {
      lastBody = b;
      const jwt = ['x', Buffer.from(JSON.stringify(nextClaims)).toString('base64url'), 'sig'].join('.');
      res.writeHead(tokenStatus, { 'content-type': 'application/json' }).end(JSON.stringify(tokenStatus === 200 ? { id_token: jwt } : { error: 'invalid_grant' }));
    });
  });
  await new Promise<void>((ok) => tokenServer.listen(0, '127.0.0.1', () => ok()));
  tokenUrl = `http://127.0.0.1:${(tokenServer.address() as AddressInfo).port}/token`;
});
afterAll(async () => {
  for (const s of servers) await s.close();
  await new Promise<void>((ok) => tokenServer.close(() => ok()));
});

async function boot(extra: Partial<ServerOptions> = {}) {
  const s = await startServer({
    port: 0, host: '127.0.0.1', publicUrl: 'https://sala.example', staticDirs: { arena: dist, play: dist }, matchSeed: 42,
    accessKey: KEY,
    google: { clientId: CLIENT, clientSecret: 'segredo', domains: [DOMAIN], authUrl: 'https://auth.example/o', tokenUrl },
    ...extra,
  });
  servers.push(s);
  return s;
}

interface Res { status: number; headers: Record<string, string | string[] | undefined>; body: string }
function get(port: number, path: string, headers: Record<string, string> = {}): Promise<Res> {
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
const setCookies = (r: Res) => (r.headers['set-cookie'] as string[] | undefined) ?? [];

/** Comeca o login e devolve state, nonce e o cookie de estado, como o navegador guardaria. */
async function start(port: number, next = '/play/?room=ABCD') {
  const r = await get(port, `/auth/google?next=${encodeURIComponent(next)}`, { host: 'sala.example' });
  expect(r.status).toBe(302);
  const loc = new URL(String(r.headers.location));
  const stateCookie = setCookies(r)[0]!.split(';')[0]!;
  return { loc, state: loc.searchParams.get('state')!, nonce: loc.searchParams.get('nonce')!, stateCookie, setCookie: setCookies(r)[0]! };
}
const good = (nonce: string, extra: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com', aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 300, nonce,
  email: `ana@${DOMAIN}`, email_verified: true, hd: DOMAIN, ...extra,
});

describe('entrar com Google', () => {
  it('pagina negada oferece o botao, sem nome de dominio', async () => {
    const s = await boot();
    const r = await get(s.port, '/play/?room=ABCD');
    expect(r.status).toBe(401);
    expect(r.body).toContain('/auth/google?next=%2Fplay%2F%3Froom%3DABCD');
    expect(r.body).not.toContain(DOMAIN);
  });

  it('sem login Google configurado, pagina negada fica como antes', async () => {
    const s = await boot({ google: undefined });
    const r = await get(s.port, '/arena/');
    expect(r.body).not.toContain('/auth/google');
    expect((await get(s.port, '/auth/google')).status).toBe(401);
  });

  it('inicio manda ao Google com state, nonce, redirect fixo e dica hd; cookie de estado curto', async () => {
    const s = await boot();
    const { loc, setCookie } = await start(s.port);
    expect(loc.origin + loc.pathname).toBe('https://auth.example/o');
    expect(loc.searchParams.get('client_id')).toBe(CLIENT);
    expect(loc.searchParams.get('redirect_uri')).toBe('https://sala.example/auth/google/callback');
    expect(loc.searchParams.get('scope')).toBe('openid email');
    expect(loc.searchParams.get('hd')).toBe(DOMAIN);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/Max-Age=600/);
    expect(setCookie).toMatch(/Path=\/auth\/google\/callback/);
  });

  it('conta do dominio: ganha o cookie de acesso e volta para a sala', async () => {
    const s = await boot();
    const { state, nonce, stateCookie } = await start(s.port);
    nextClaims = good(nonce);
    const r = await get(s.port, `/auth/google/callback?code=abc&state=${state}`, { cookie: stateCookie });
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe('/play/?room=ABCD');
    const access = setCookies(r).find((c) => c.startsWith(`${ACCESS_COOKIE}=`))!;
    expect(access).toMatch(/HttpOnly/);
    expect(new URLSearchParams(lastBody).get('client_secret')).toBe('segredo');
    expect(new URLSearchParams(lastBody).get('code')).toBe('abc');
    const page = await get(s.port, '/play/?room=ABCD', { cookie: access.split(';')[0]! });
    expect(page.status).toBe(200);
  });

  it.each([
    ['hd de outro dominio', { hd: 'outro.example', email: 'ana@outro.example' }],
    ['conta pessoal sem hd', { hd: undefined, email: 'ana@gmail.com' }],
    ['email nao verificado', { email_verified: false }],
    ['aud de outro cliente', { aud: 'outro-cliente' }],
    ['iss estranho', { iss: 'https://evil.example' }],
    ['token vencido', { exp: 1 }],
    ['email fora do hd', { email: 'ana@outro.example' }],
  ])('recusa: %s', async (_name, extra) => {
    const s = await boot();
    const { state, nonce, stateCookie } = await start(s.port);
    nextClaims = good(nonce, extra);
    const r = await get(s.port, `/auth/google/callback?code=abc&state=${state}`, { cookie: stateCookie });
    expect(r.status).toBe(403);
    expect(setCookies(r).some((c) => c.startsWith(`${ACCESS_COOKIE}=`))).toBe(false);
  });

  it('recusa nonce trocado, state trocado ou sem cookie de estado', async () => {
    const s = await boot();
    const a = await start(s.port);
    nextClaims = good('outro-nonce');
    expect((await get(s.port, `/auth/google/callback?code=abc&state=${a.state}`, { cookie: a.stateCookie })).status).toBe(403);
    const b = await start(s.port);
    nextClaims = good(b.nonce);
    expect((await get(s.port, `/auth/google/callback?code=abc&state=errado`, { cookie: b.stateCookie })).status).toBe(400);
    expect((await get(s.port, `/auth/google/callback?code=abc&state=${b.state}`)).status).toBe(400);
  });

  it('next fora do site vira /', async () => {
    expect(safeNext('//evil.example/x')).toBe('/');
    expect(safeNext('/\\evil.example')).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext('/play/?room=ABCD')).toBe('/play/?room=ABCD');
    const s = await boot();
    const { state, nonce, stateCookie } = await start(s.port, '//evil.example');
    nextClaims = good(nonce);
    const r = await get(s.port, `/auth/google/callback?code=abc&state=${state}`, { cookie: stateCookie });
    expect(r.headers.location).toBe('/');
  });

  it('token endpoint com erro: 502, sem cookie', async () => {
    const s = await boot();
    const { state, nonce, stateCookie } = await start(s.port);
    nextClaims = good(nonce);
    tokenStatus = 400;
    try {
      const r = await get(s.port, `/auth/google/callback?code=abc&state=${state}`, { cookie: stateCookie });
      expect(r.status).toBe(502);
      expect(setCookies(r).some((c) => c.startsWith(`${ACCESS_COOKIE}=`))).toBe(false);
    } finally { tokenStatus = 200; }
    const down = await boot({ google: { clientId: CLIENT, clientSecret: 's', domains: [DOMAIN], tokenUrl: 'http://127.0.0.1:1/token' } });
    const b = await start(down.port);
    expect((await get(down.port, `/auth/google/callback?code=abc&state=${b.state}`, { cookie: b.stateCookie })).status).toBe(502);
  });

  it('usuario cancelou no Google (sem code): 403, e tentar de novo leva de volta a sala', async () => {
    const s = await boot();
    const { state, stateCookie } = await start(s.port);
    const r = await get(s.port, `/auth/google/callback?error=access_denied&state=${state}`, { cookie: stateCookie });
    expect(r.status).toBe(403);
    expect(r.body).toContain('/auth/google?next=%2Fplay%2F%3Froom%3DABCD');
  });

  it('login comecado fora do host de PUBLIC_URL vai para ele antes do Google', async () => {
    const s = await boot();
    const r = await get(s.port, '/auth/google?next=%2Fplay%2F%3Froom%3DABCD');
    expect(r.status).toBe(302);
    expect(r.headers.location).toBe('https://sala.example/auth/google?next=%2Fplay%2F%3Froom%3DABCD');
    expect(setCookies(r)).toEqual([]);
  });

  it('atras de HTTPS os dois cookies saem Secure; HEAD nao gasta o codigo', async () => {
    const s = await boot();
    const https = { 'x-forwarded-proto': 'https' };
    const r0 = await get(s.port, '/auth/google', { ...https, host: 'sala.example' });
    expect(setCookies(r0)[0]).toMatch(/; Secure/);
    const loc = new URL(String(r0.headers.location));
    const stateCookie = setCookies(r0)[0]!.split(';')[0]!;
    nextClaims = good(loc.searchParams.get('nonce')!);
    const r = await get(s.port, `/auth/google/callback?code=abc&state=${loc.searchParams.get('state')}`, { cookie: stateCookie, ...https });
    expect(r.status).toBe(302);
    for (const c of setCookies(r)) expect(c).toMatch(/; Secure/);
    const head = await new Promise<number>((ok) => {
      request({ host: '127.0.0.1', port: s.port, path: '/auth/google/callback?code=x&state=y', method: 'HEAD' }, (res) => ok(res.statusCode ?? 0)).end();
    });
    expect(head).toBe(405);
  });

  it('email em dominio secundario listado passa; nao listado nao', () => {
    const o = { clientId: CLIENT, nonce: 'n', domains: [DOMAIN, 'alias.example'], nowSec: 0 };
    expect(checkClaims({ ...good('n'), email: 'ana@alias.example' }, o).ok).toBe(true);
    expect(checkClaims({ ...good('n'), email: 'ana@fora.example' }, o).ok).toBe(false);
    expect(checkClaims({ ...good('n'), aud: ['x', CLIENT] }, o).ok).toBe(false);
  });

  it('next com caractere de controle vira /', () => {
    expect(safeNext('/\u0001')).toBe('/');
    expect(safeNext('/a b')).toBe('/');
  });

  it('login Google sem chave ou sem publicUrl nao sobe', async () => {
    const google = { clientId: CLIENT, clientSecret: 's', domains: [DOMAIN] };
    await expect(startServer({ port: 0, host: '127.0.0.1', staticDirs: { arena: dist, play: dist }, publicUrl: 'https://x', google })).rejects.toThrow(/accessKey/);
    await expect(startServer({ port: 0, host: '127.0.0.1', staticDirs: { arena: dist, play: dist }, accessKey: KEY, google })).rejects.toThrow(/publicUrl/);
    await expect(startServer({ port: 0, host: '127.0.0.1', staticDirs: { arena: dist, play: dist }, accessKey: KEY, publicUrl: 'https://x', google: { ...google, domains: [' '] } })).rejects.toThrow(/dominio/);
  });

  it('checkClaims aceita aud em lista e email_verified em texto', () => {
    const v = checkClaims({ ...good('n'), aud: ['x', CLIENT], azp: CLIENT, email_verified: 'true', hd: 'TIME.example' }, { clientId: CLIENT, nonce: 'n', domains: [DOMAIN], nowSec: 0 });
    expect(v).toEqual({ ok: true, email: `ana@${DOMAIN}` });
  });
});
