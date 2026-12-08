// "Entrar com Google" (OIDC, fluxo de codigo): alternativa ao link com chave para contas de dominios
// Google Workspace permitidos. Quem passa recebe o mesmo cookie de acesso que o link da.
// /** [decision] OIDC sem biblioteca: troca de codigo direto com o token endpoint do Google por TLS
//  · @context o link com ?k= e pouco pratico para colegas com conta do Workspace do time
//  · @reason OIDC Core 3.1.3.7: id_token recebido direto do token endpoint por TLS dispensa checar assinatura;
//    zero dependencia nova; a regra que importa (dominio) e o claim hd checado aqui no servidor, nunca so a dica hd da URL
//  · @impact so liga com client id + secret + dominios + PUBLIC_URL; o link e o QR com chave seguem valendo para todos */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface GoogleAuthOptions {
  clientId: string;
  clientSecret: string;
  /** Dominios Google Workspace aceitos (claim hd), ex. ['exemplo.com.br']. */
  domains: string[];
  /** So testes: endpoints falsos. */
  authUrl?: string;
  tokenUrl?: string;
}

export const GOOGLE_START = '/auth/google';
export const GOOGLE_CALLBACK = '/auth/google/callback';
const STATE_COOKIE = 'septower_oauth';
const STATE_MAX_AGE = 600;
const GOOGLE_ISS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/** Caminho local seguro para voltar depois do login; qualquer outra coisa vira '/'. */
export function safeNext(next: string | null | undefined): string {
  return typeof next === 'string' && next.length <= 512 && /^\/(?![/\\])[\x21-\x5b\x5d-\x7e]*$/.test(next) ? next : '/';
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function b64urlJson(part: string | undefined): Record<string, unknown> | null {
  if (!part) return null;
  try {
    const v: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export type ClaimsVerdict = { ok: true; email: string } | { ok: false; why: string };

/** Regras do id_token. Exportada para teste direto. */
export function checkClaims(c: Record<string, unknown>, o: { clientId: string; nonce: string; domains: string[]; nowSec: number }): ClaimsVerdict {
  if (typeof c.iss !== 'string' || !GOOGLE_ISS.has(c.iss)) return { ok: false, why: 'iss' };
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(o.clientId)) return { ok: false, why: 'aud' };
  if (aud.length > 1 && c.azp !== o.clientId) return { ok: false, why: 'azp' };
  if (typeof c.exp !== 'number' || c.exp <= o.nowSec) return { ok: false, why: 'exp' };
  if (typeof c.nonce !== 'string' || !sameText(c.nonce, o.nonce)) return { ok: false, why: 'nonce' };
  if (c.email_verified !== true && c.email_verified !== 'true') return { ok: false, why: 'email_verified' };
  const hd = typeof c.hd === 'string' ? c.hd.toLowerCase() : '';
  if (!hd || !o.domains.includes(hd)) return { ok: false, why: 'hd' };
  // hd e quem decide; o email pode estar num dominio secundario do mesmo Workspace, desde que listado.
  const email = typeof c.email === 'string' ? c.email.toLowerCase() : '';
  if (!o.domains.some((d) => email.endsWith(`@${d}`))) return { ok: false, why: 'email' };
  return { ok: true, email };
}

function stateCookie(value: string, maxAge: number, secure: string): string {
  return `${STATE_COOKIE}=${value}; Path=${GOOGLE_CALLBACK}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FAIL_HTML = (msg: string, next: string) => '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex, nofollow">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Acesso restrito</title>'
  + `<p>${escHtml(msg)}</p><p><a href="${GOOGLE_START}?next=${encodeURIComponent(next)}">Tentar de novo</a> ou abra o link de convite.</p>\n`;

/**
 * Atende /auth/google e /auth/google/callback. Devolve false se o caminho nao e dele.
 * grant(secure) devolve o Set-Cookie de acesso que o login aprovado recebe.
 */
export function createGoogleAuth(o: GoogleAuthOptions, base: string, grant: (secure: string) => string) {
  const domains = o.domains.map((d) => d.trim().toLowerCase()).filter(Boolean);
  if (domains.length === 0) throw new Error('login Google sem dominio permitido (SEPTOWER_GOOGLE_DOMAINS)');
  const redirectUri = `${base}${GOOGLE_CALLBACK}`;
  const baseHost = new URL(base).host;
  const authUrl = o.authUrl ?? 'https://accounts.google.com/o/oauth2/v2/auth';
  const tokenUrl = o.tokenUrl ?? 'https://oauth2.googleapis.com/token';

  function fail(res: ServerResponse, status: number, msg: string, secure: string, next = '/'): void {
    res.writeHead(status, {
      'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
      'set-cookie': stateCookie('', 0, secure),
    }).end(FAIL_HTML(msg, next));
  }

  async function handle(req: IncomingMessage, res: ServerResponse, path: string, params: URLSearchParams): Promise<boolean> {
    if (path !== GOOGLE_START && path !== GOOGLE_CALLBACK) return false;
    // HEAD nao pode gastar o codigo de uso unico do callback.
    if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }).end(); return true; }
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    if (path === GOOGLE_START) {
      // O cookie de estado so volta no callback se o login comecar no mesmo host de PUBLIC_URL (localhost, IP da LAN).
      if (req.headers.host !== baseHost) {
        res.writeHead(302, { location: `${base}${GOOGLE_START}?next=${encodeURIComponent(safeNext(params.get('next')))}`, 'cache-control': 'no-store' }).end();
        return true;
      }
      const state = randomBytes(18).toString('base64url');
      const nonce = randomBytes(18).toString('base64url');
      const next = Buffer.from(safeNext(params.get('next'))).toString('base64url');
      const q = new URLSearchParams({
        client_id: o.clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email',
        state, nonce, prompt: 'select_account',
        // So dica para o seletor de contas; quem decide e o claim hd checado no callback.
        ...(domains.length === 1 ? { hd: domains[0]! } : {}),
      });
      res.writeHead(302, {
        'set-cookie': stateCookie(`${state}.${nonce}.${next}`, STATE_MAX_AGE, secure),
        location: `${authUrl}?${q}`,
        'cache-control': 'no-store',
      }).end();
      return true;
    }
    // state, nonce e next vao em base64url (sem '.'), entao '.' separa os tres sem ambiguidade.
    const saved = cookie(req, STATE_COOKIE)?.split('.') ?? [];
    const [state, nonce, nextB64] = saved;
    const next = safeNext(Buffer.from(nextB64 ?? '', 'base64url').toString('utf8'));
    const code = params.get('code');
    if (saved.length !== 3 || !state || !nonce || !sameText(params.get('state') ?? '', state)) {
      fail(res, 400, 'O login expirou ou veio de outra aba.', secure);
      return true;
    }
    if (!code) {
      fail(res, 403, 'Login com Google cancelado.', secure, next);
      return true;
    }
    let claims: Record<string, unknown> | null = null;
    try {
      const r = await fetch(tokenUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code',
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await r.json().catch(() => null)) as { id_token?: unknown } | null;
      if (r.ok && typeof body?.id_token === 'string') claims = b64urlJson(body.id_token.split('.')[1]);
    } catch {
      claims = null;
    }
    if (!claims) {
      fail(res, 502, 'Não consegui confirmar o login com o Google.', secure, next);
      return true;
    }
    const v = checkClaims(claims, { clientId: o.clientId, nonce, domains, nowSec: Math.floor(Date.now() / 1000) });
    if (!v.ok) {
      console.log(`septower: login Google recusado (${v.why})`);
      fail(res, 403, 'Esta conta Google não tem acesso. Use a conta do trabalho ou o link de convite.', secure, next);
      return true;
    }
    console.log(`septower: login Google ok ${v.email}`);
    res.writeHead(302, {
      'set-cookie': [grant(secure), stateCookie('', 0, secure)],
      location: next,
      'cache-control': 'no-store',
    }).end();
    return true;
  }

  return { handle };
}

function cookie(req: IncomingMessage, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
