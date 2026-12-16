// "Entrar com Google" (OIDC, fluxo de codigo com PKCE): alternativa ao link com chave para contas de
// dominios Google Workspace permitidos e para os emails de admin. Quem passa recebe uma sessao propria,
// assinada e curta, conferida de novo contra a configuracao a cada pedido.
// /** [decision] OIDC sem biblioteca, com as praticas de mercado: state + nonce + PKCE S256, assinatura RS256 do
//  id_token conferida com as chaves publicas (JWKS) do Google, iss/aud/azp/exp/iat, email_verified e claim hd
//  · @context o link com ?k= e pouco pratico para colegas com conta do Workspace do time; o dono pediu admin e boas praticas
//  · @reason zero dependencia nova; a regra que importa (dominio/admin) e decidida no servidor, nunca pela dica hd da URL;
//    sessao assinada (HMAC) em vez da chave compartilhada: expira em 12 h e cai na hora se o email sai da configuracao
//  · @impact so liga com client id + secret + segredo de sessao + (dominios ou admins) + PUBLIC_URL; link e QR com chave seguem */
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify, type JsonWebKey, type KeyObject } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ACCESS_HEADERS, renderAccessPage } from './access-page.js';

export interface GoogleAuthOptions {
  clientId: string;
  clientSecret: string;
  /** Dominios Google Workspace aceitos (claim hd), ex. ['exemplo.com.br']; ['*'] aceita qualquer conta Google com email verificado (gmail incluso). */
  domains: string[];
  /** Emails com papel de admin (podem ser de fora dos dominios, ex. gmail.com). */
  adminEmails?: string[];
  /** Chave HMAC da sessao (>= 32 caracteres). */
  sessionSecret: string;
  /** Duracao da sessao em segundos (padrao 12 h). */
  sessionMaxAgeSec?: number;
  /** So testes: endpoints falsos. */
  authUrl?: string;
  tokenUrl?: string;
  jwksUrl?: string;
}

export interface Session { email: string; admin: boolean }
interface Grant extends Session { hd: string }

export const GOOGLE_START = '/auth/google';
export const GOOGLE_CALLBACK = '/auth/google/callback';
export const GOOGLE_LOGOUT = '/auth/logout';
/** Quem esta conectado (JSON com o email, ou 204): arena e controle usam para mostrar "Sair". */
export const GOOGLE_ME = '/auth/me';
/** __Host-: so HTTPS, Path=/, sem Domain; nenhum subdominio consegue plantar ou ler. Em dev (http) fica sem o prefixo. */
export const SESSION_COOKIE = '__Host-septower_s';
const SESSION_COOKIE_DEV = 'septower_s';
/**
 * Paginas HTML do acesso e do admin: sem moldura de outro site, sem script, sem Referer para fora.
 * same-origin, nao no-referrer: com no-referrer o navegador manda Origin: null no POST e o admin nao fecharia sala.
 */
export const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
  'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const STATE_COOKIE = 'septower_oauth';
const STATE_MAX_AGE = 600;
const GOOGLE_ISS = new Set(['https://accounts.google.com', 'accounts.google.com']);
/** Google e autoridade sobre o email so no gmail e no dominio do proprio Workspace (hd). */
const GOOGLE_MAIL = ['gmail.com', 'googlemail.com'];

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
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const norm = (list: string[] | undefined) => (list ?? []).map((d) => d.trim().toLowerCase()).filter(Boolean);
const domainOf = (email: string) => email.slice(email.lastIndexOf('@') + 1);

export type ClaimsVerdict = { ok: true; email: string; admin: boolean; hd: string } | { ok: false; why: string };

/** Regras do id_token (depois da assinatura). Exportada para teste direto. */
export function checkClaims(
  c: Record<string, unknown>,
  o: { clientId: string; nonce: string; domains: string[]; admins?: string[]; nowSec: number },
): ClaimsVerdict {
  if (typeof c.iss !== 'string' || !GOOGLE_ISS.has(c.iss)) return { ok: false, why: 'iss' };
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(o.clientId)) return { ok: false, why: 'aud' };
  if (aud.length > 1 && c.azp !== o.clientId) return { ok: false, why: 'azp' };
  if (typeof c.exp !== 'number' || c.exp <= o.nowSec) return { ok: false, why: 'exp' };
  // Relogio torto nao deve aceitar token "do futuro" alem de 5 min.
  if (typeof c.iat === 'number' && c.iat > o.nowSec + 300) return { ok: false, why: 'iat' };
  if (typeof c.nonce !== 'string' || !sameText(c.nonce, o.nonce)) return { ok: false, why: 'nonce' };
  if (c.email_verified !== true && c.email_verified !== 'true') return { ok: false, why: 'email_verified' };
  const email = typeof c.email === 'string' ? c.email.toLowerCase() : '';
  if (!email.includes('@')) return { ok: false, why: 'email' };
  const hd = typeof c.hd === 'string' ? c.hd.toLowerCase() : '';
  const authoritative = GOOGLE_MAIL.includes(domainOf(email)) || (hd !== '' && domainOf(email) === hd);
  // Admin so quando o Google responde pelo email; senao cai na regra de membro abaixo.
  if (authoritative && (o.admins ?? []).includes(email)) return { ok: true, email, admin: true, hd };
  // '*': qualquer conta Google com email verificado entra como membro (gmail ou qualquer Workspace).
  if (o.domains.includes(ANY_GOOGLE)) return { ok: true, email, admin: false, hd };
  // hd e quem decide; o email pode estar num dominio secundario do mesmo Workspace, desde que listado.
  if (!hd || !o.domains.includes(hd)) return { ok: false, why: 'hd' };
  if (!o.domains.includes(domainOf(email))) return { ok: false, why: 'email' };
  return { ok: true, email, admin: false, hd };
}

/** Chaves publicas do Google, em cache pelo max-age do proprio Google. */
function jwksCache(url: string) {
  let keys = new Map<string, KeyObject>();
  let until = 0;
  let lastFetch = 0;
  let inflight: Promise<void> | null = null;
  /** Uma busca por vez; se falhar, segue com as chaves que ja tinha. */
  const refresh = () => (inflight ??= load().catch(() => {}).finally(() => { inflight = null; }));
  async function load(): Promise<void> {
    lastFetch = Date.now();
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`jwks ${r.status}`);
    const body = (await r.json()) as { keys?: Array<Record<string, unknown>> };
    const next = new Map<string, KeyObject>();
    for (const k of body.keys ?? []) {
      if (k.kty !== 'RSA' || typeof k.kid !== 'string') continue;
      next.set(k.kid, createPublicKey({ key: k as JsonWebKey, format: 'jwk' }));
    }
    keys = next;
    const age = /max-age=(\d+)/.exec(r.headers.get('cache-control') ?? '')?.[1];
    until = Date.now() + Math.min(Number(age ?? 3600), 86_400) * 1000;
  }
  return async (kid: string): Promise<KeyObject | null> => {
    if (Date.now() >= until) await refresh();
    // Chave nova (rotacao do Google): busca de novo, no maximo uma vez por minuto.
    if (!keys.has(kid) && Date.now() - lastFetch > 60_000) await refresh();
    return keys.get(kid) ?? null;
  };
}

/** Confere a assinatura RS256 e devolve os claims, ou null. */
export async function verifyIdToken(jwt: string, keyFor: (kid: string) => Promise<KeyObject | null>): Promise<Record<string, unknown> | null> {
  const parts = jwt.split('.');
  if (parts.length !== 3) return null;
  const header = b64urlJson(parts[0]);
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
  const key = await keyFor(header.kid);
  if (!key) return null;
  const ok = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2]!, 'base64url'));
  return ok ? b64urlJson(parts[1]) : null;
}

function cookieAttrs(path: string, maxAge: number, secure: string): string {
  return `Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

/** Valor de SEPTOWER_GOOGLE_DOMAINS que aceita qualquer conta Google. */
export const ANY_GOOGLE = '*';

/** Atende /auth/google, /auth/google/callback e /auth/logout; le e valida a sessao dos outros pedidos. */
export function createGoogleAuth(o: GoogleAuthOptions, base: string, alsoClear: string[] = [], template: string | null = null) {
  const domains = norm(o.domains);
  const admins = norm(o.adminEmails);
  if (domains.length === 0 && admins.length === 0) throw new Error('login Google sem dominio nem admin (SEPTOWER_GOOGLE_DOMAINS / SEPTOWER_ADMIN_EMAILS)');
  if (o.sessionSecret.length < 32) throw new Error('SEPTOWER_SESSION_SECRET precisa de 32+ caracteres');
  const hmacKey = createHash('sha256').update(`septower-session\0${o.sessionSecret}`).digest();
  const maxAge = o.sessionMaxAgeSec ?? 12 * 3600;
  const redirectUri = `${base}${GOOGLE_CALLBACK}`;
  const baseHost = new URL(base).host;
  // Secure pelo endereco publico, nao por cabecalho que o cliente manda.
  const https = new URL(base).protocol === 'https:';
  const secure = https ? '; Secure' : '';
  const sessionName = https ? SESSION_COOKIE : SESSION_COOKIE_DEV;
  const authUrl = o.authUrl ?? 'https://accounts.google.com/o/oauth2/v2/auth';
  const tokenUrl = o.tokenUrl ?? 'https://oauth2.googleapis.com/token';
  const keyFor = jwksCache(o.jwksUrl ?? 'https://www.googleapis.com/oauth2/v3/certs');
  // A dica hd limita o seletor ao dominio; com admin de fora (gmail) ou com '*' ela atrapalharia.
  const anyGoogle = domains.includes(ANY_GOOGLE);
  const hdHint = !anyGoogle && domains.length === 1 && admins.every((e) => domainOf(e) === domains[0]) ? domains[0] : undefined;

  const sign = (payload: string) => createHmac('sha256', hmacKey).update(payload).digest('base64url');

  function sessionCookie(s: Grant): string {
    const payload = Buffer.from(JSON.stringify({
      i: randomBytes(12).toString('base64url'), e: s.email, a: s.admin ? 1 : 0, d: s.hd, x: Date.now() / 1000 + maxAge,
    })).toString('base64url');
    return `${sessionName}=${payload}.${sign(payload)}; ${cookieAttrs('/', maxAge, secure)}`;
  }

  /** Sessao valida e ainda permitida pela configuracao atual (tirar o email ou o dominio corta na hora). */
  function session(req: IncomingMessage): Session | null {
    const v = cookie(req, sessionName);
    const dot = v?.indexOf('.') ?? -1;
    if (!v || dot < 1) return null;
    const payload = v.slice(0, dot);
    if (!sameText(v.slice(dot + 1), sign(payload))) return null;
    const p = b64urlJson(payload);
    if (!p || typeof p.e !== 'string' || typeof p.x !== 'number' || p.x <= Date.now() / 1000) return null;
    const email = p.e;
    // Admin: entrou como admin e segue na lista (a autoridade do Google foi checada no login).
    if (p.a === 1 && admins.includes(email)) return { email, admin: true };
    // Membro: dominio do email E o hd do login seguem permitidos ('*' cobre todos); tirar qualquer um corta a sessao.
    if (anyGoogle) return { email, admin: false };
    const hd = typeof p.d === 'string' ? p.d : '';
    return domains.includes(domainOf(email)) && domains.includes(hd) ? { email, admin: false } : null;
  }

  function fail(res: ServerResponse, status: number, msg: string, next = '/'): void {
    res.writeHead(status, {
      ...ACCESS_HEADERS,
      'set-cookie': `${STATE_COOKIE}=; ${cookieAttrs(GOOGLE_CALLBACK, 0, secure)}`,
    }).end(renderAccessPage(template, {
      title: 'Entrar', heading: 'Não deu para entrar', lead: msg,
      googleHref: `${GOOGLE_START}?next=${encodeURIComponent(next)}`, googleLabel: 'Tentar de novo com Google',
      note: 'Tem um link de convite ou o QR da sala? Abra o link: ele entra direto.',
      back: { href: '/', label: 'Voltar ao início' },
    }));
  }

  async function handle(req: IncomingMessage, res: ServerResponse, path: string, params: URLSearchParams): Promise<boolean> {
    if (path !== GOOGLE_START && path !== GOOGLE_CALLBACK && path !== GOOGLE_LOGOUT) return false;
    // Sair: GET mostra a confirmacao, POST com token anti-CSRF sai (outro site nao desloga ninguem).
    // O resto e GET (HEAD nao gasta o codigo do callback).
    if (path === GOOGLE_LOGOUT && req.method === 'GET') {
      const s = session(req);
      const logout = { action: GOOGLE_LOGOUT, csrf: csrf(req) };
      // Cancelar volta para a tela de onde veio (controle com a sala, espectadora), nunca para outro site.
      const back = safeNext(params.get('back'));
      res.writeHead(200, ACCESS_HEADERS).end(renderAccessPage(template, s
        ? { title: 'Sair', heading: 'Sair do septower?', lead: `Conectado como ${s.email}. Sair encerra a sessão neste aparelho.`,
          logout, back: { href: back, label: 'Voltar sem sair' } }
        : cookie(req, sessionName)
          // Sessao vencida: o cookie ainda existe e sair apaga ele (e a chave do link e o convite).
          ? { title: 'Sair', heading: 'Sua sessão já terminou', lead: 'Você pode limpar o acesso guardado neste aparelho.',
            logout, back: { href: '/', label: 'Voltar ao início' } }
          : { title: 'Sair', heading: 'Nenhuma conta conectada', lead: 'Este aparelho não está conectado com Google.',
            back: { href: '/', label: 'Voltar ao início' } }));
      return true;
    }
    const want = path === GOOGLE_LOGOUT ? 'POST' : 'GET';
    if (req.method !== want) { res.writeHead(405, { allow: path === GOOGLE_LOGOUT ? 'GET, POST' : want }).end(); return true; }
    if (path === GOOGLE_LOGOUT) {
      const form = await readForm(req);
      // Sessao vencida tambem sai: o token anti-CSRF e preso ao cookie, nao a validade dele.
      if (!cookie(req, sessionName) || form === null || !csrfOk(req, form.get('csrf'))) { res.writeHead(403).end(); return true; }
      audit('logout', { email: session(req)?.email ?? null });
      // Sai de tudo: sessao, chave do link e convite de sala. Roubo de sessao: trocar SEPTOWER_SESSION_SECRET derruba todas.
      res.writeHead(302, {
        'set-cookie': [sessionName, ...alsoClear].map((n) => `${n}=; ${cookieAttrs('/', 0, secure)}`),
        location: '/', 'cache-control': 'no-store',
      }).end();
      return true;
    }
    if (path === GOOGLE_START) {
      // O cookie de estado so volta no callback se o login comecar no mesmo host de PUBLIC_URL (localhost, IP da LAN).
      // Uma vez so: proxy que reescreve o Host nao vira loop de redirecionamento.
      if (req.headers.host !== baseHost && !params.has('canon')) {
        res.writeHead(302, { location: `${base}${GOOGLE_START}?canon=1&next=${encodeURIComponent(safeNext(params.get('next')))}`, 'cache-control': 'no-store' }).end();
        return true;
      }
      const state = randomBytes(18).toString('base64url');
      const nonce = randomBytes(18).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const next = Buffer.from(safeNext(params.get('next'))).toString('base64url');
      const q = new URLSearchParams({
        client_id: o.clientId, redirect_uri: redirectUri, response_type: 'code', scope: 'openid email',
        state, nonce, prompt: 'select_account',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        // So dica para o seletor de contas; quem decide e o claim hd checado no callback.
        ...(hdHint ? { hd: hdHint } : {}),
      });
      res.writeHead(302, {
        // Os quatro campos sao base64url (sem '.'), entao '.' os separa sem ambiguidade.
        'set-cookie': `${STATE_COOKIE}=${state}.${nonce}.${verifier}.${next}; ${cookieAttrs(GOOGLE_CALLBACK, STATE_MAX_AGE, secure)}`,
        location: `${authUrl}?${q}`,
        'cache-control': 'no-store',
      }).end();
      return true;
    }

    const saved = cookie(req, STATE_COOKIE)?.split('.') ?? [];
    const [state, nonce, verifier, nextB64] = saved;
    const next = safeNext(Buffer.from(nextB64 ?? '', 'base64url').toString('utf8'));
    const code = params.get('code');
    if (saved.length !== 4 || !state || !nonce || !verifier || !sameText(params.get('state') ?? '', state)) {
      fail(res, 400, 'O login expirou ou veio de outra aba.');
      return true;
    }
    if (!code) {
      fail(res, 403, 'Login com Google cancelado.', next);
      return true;
    }
    let claims: Record<string, unknown> | null = null;
    try {
      const r = await fetch(tokenUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: redirectUri,
          grant_type: 'authorization_code', code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await r.json().catch(() => null)) as { id_token?: unknown } | null;
      if (r.ok && typeof body?.id_token === 'string') claims = await verifyIdToken(body.id_token, keyFor);
    } catch {
      claims = null;
    }
    if (!claims) {
      fail(res, 502, 'Não consegui confirmar o login com o Google.', next);
      return true;
    }
    const v = checkClaims(claims, { clientId: o.clientId, nonce, domains, admins, nowSec: Math.floor(Date.now() / 1000) });
    if (!v.ok) {
      audit('login_refused', { why: v.why, hd: typeof claims.hd === 'string' ? claims.hd : null });
      fail(res, 403, 'Esta conta Google não tem acesso. Use a conta do trabalho ou o link de convite.', next);
      return true;
    }
    audit('login', { email: v.email, admin: v.admin });
    res.writeHead(302, {
      'set-cookie': [sessionCookie({ email: v.email, admin: v.admin, hd: v.hd }), `${STATE_COOKIE}=; ${cookieAttrs(GOOGLE_CALLBACK, 0, secure)}`],
      location: next,
      'cache-control': 'no-store',
    }).end();
    return true;
  }

  /** Token anti-CSRF preso a sessao atual: muda quando a sessao muda. */
  function csrf(req: IncomingMessage): string {
    return createHmac('sha256', hmacKey).update(`csrf\0${cookie(req, sessionName) ?? ''}`).digest('base64url');
  }
  const csrfOk = (req: IncomingMessage, given: string | null) => typeof given === 'string' && sameText(given, csrf(req));

  return { handle, session, csrf, csrfOk };
}

/** Trilha de auditoria: uma linha JSON por evento no log do processo (o Fly guarda). */
export function audit(event: string, data: Record<string, unknown>): void {
  console.log(`septower-audit ${JSON.stringify({ at: new Date().toISOString(), event, ...data })}`);
}

/** Corpo de formulario pequeno (ate 2 KB, 10 s); null se passar disso. */
export function readForm(req: IncomingMessage): Promise<URLSearchParams | null> {
  return new Promise((ok) => {
    let body = '';
    req.setEncoding('utf8');
    req.setTimeout(10_000, () => { ok(null); req.destroy(); });
    req.on('data', (d: string) => { body += d; if (body.length > 2048) { ok(null); req.destroy(); } });
    req.on('end', () => ok(new URLSearchParams(body)));
    req.on('error', () => ok(null));
  });
}

function cookie(req: IncomingMessage, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
