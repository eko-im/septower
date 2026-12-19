// HTTP (arena e controle) + WebSocket /ws no mesmo porto. Unico lugar onde a fisica roda.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  initPhysics, parseClientMsg, PHYSICS, MAX_MESSAGE_BYTES, ROOM_CODE_LENGTH, ROOM_CODE_LETTERS,
  type ClientMsg, type ServerMsg,
} from '@septower/shared';
import { ACCESS_HEADERS, renderAccessPage } from './access-page.js';
import { adminHtml } from './admin.js';
import { audit, createGoogleAuth, GOOGLE_LOGOUT, GOOGLE_ME, GOOGLE_START, PAGE_HEADERS, readForm, type GoogleAuthOptions } from './google-auth.js';
import { Room, type Peer, type RoomOptions } from './room.js';

export interface ServerOptions {
  port: number;
  host?: string;
  /** Base do QR/join (ex. https://sala.exemplo). Sem isso: primeiro IPv4 da LAN. */
  publicUrl?: string;
  /** Pastas de build do Vite servidas em `/arena/`, `/play/` e, opcionalmente, na raiz. */
  staticDirs: { arena: string; play: string; site?: string };
  /** Sala sem nenhum socket por este tempo some. */
  roomIdleMs?: number;
  /** Balde de mensagens por socket: capacidade e recarga por segundo. */
  rateBurst?: number;
  ratePerSec?: number;
  botEveryTicks?: number;
  /** Ritmo do bot em sala com humano (CA-04). Padrao 330 ticks = 2,75 s; so bots usam botEveryTicks. */
  humanBotEveryTicks?: number;
  /** Replay local: fixa as pecas, o elenco e as decisoes dos bots; nunca vai pelo protocolo. */
  matchSeed?: number;
  /** So dev/E2E: meta de altura baixa para a partida acabar rapido. */
  devGoalHeight?: number;
  /** So playtest (#159): cada recusa bad_target com o estado do alvo na recusa (ver RoomOptions). */
  onBadTarget?: RoomOptions['onBadTarget'];
  /** Teto de salas vivas: cada sala em jogo custa CPU no mesmo loop de 120 Hz. */
  maxRooms?: number;
  /** Teto de salas vivas criadas pelo mesmo IP (CA-02): 8 abas de uma pessoa nao travam o servidor. */
  maxRoomsPerIp?: number;
  /** #78: `watch`/`join` com sala inexistente que um socket pode errar antes de ser fechado (4029). */
  guessFailsPerSocket?: number;
  /** #78: erros de `watch`/`join` por IP na janela antes do bloqueio; o bloqueio dobra a cada reincidencia. */
  guessFailsPerIp?: number;
  guessWindowMs?: number;
  /** #78: teto de entradas no mapa de palpites por IP; passou, descarta a mais velha (IPv6 contam por /64). */
  guessMaxIps?: number;
  /** #78: sockets abertos ao mesmo tempo por IP (o escritorio inteiro sai num IP so: folga grande). */
  maxSocketsPerIp?: number;
  /**
   * Cabecalho com o IP do cliente, posto pelo proxy (ex. fly-client-ip). So use atras de um proxy
   * que sobrescreve o cabecalho: direto na internet ele e falsificavel. Sem isto: IP do socket.
   */
  clientIpHeader?: string;
  /** Chave do time: paginas e /ws exigem ?k= ou o cookie. Sem ela o site fica aberto (dev, CI). */
  accessKey?: string;
  /** Entrar com Google (dominios Workspace e admins) e pagina /admin/; exige accessKey e publicUrl. */
  google?: GoogleAuthOptions;
  /**
   * So o playtest simulado: sem loop de parede; o tempo do jogo so anda por `step()`.
   * Mesma seed + mesmos comandos = mesma partida (#91). Jogo real nunca liga isto.
   */
  manualClock?: boolean;
}

export interface Stats {
  rooms: number;
  /** Passos ativos do agendador desde o boot, nao passos por sala. */
  ticks: number;
  /** Ms por passo completo nas ultimas 16.384 amostras ativas; inclui o envio sincrono, nao a entrega. */
  tickP50Ms: number;
  tickP99Ms: number;
  tickMaxMs: number;
  /** Soma do trabalho dos bots / de Match.step() de todas as salas, nos mesmos passos acima. */
  tickBotP99Ms: number;
  tickPhysicsP99Ms: number;
  tickSamples: number;
  /** Passos inteiros de backlog descartados com pelo menos uma partida ainda ativa, desde o boot. */
  droppedTicks: number;
  dropped: { bad: number; rate: number };
}

export interface SeptowerServer {
  port: number;
  url: string;
  /** Mesmo maximo da janela de stats(), sem ordenar as amostras. */
  tickMaxMs(): number;
  stats(): Stats;
  /** So com manualClock: avanca `ticks` passos de 1/120 s. */
  step(ticks?: number): void;
  /** Partidas em curso agora (Room.live). */
  liveMatches(): number;
  /**
   * #77: para de criar salas e espera as partidas em curso acabarem, ate `maxMs`.
   * Devolve quantas ainda estavam em curso no fim (0 = saiu limpo).
   */
  drain(maxMs: number): Promise<number>;
  /** Fecha tudo; os sockets das salas recebem 1012 (servidor reiniciando). */
  close(): Promise<void>;
}

export const TICK_WINDOW = 16_384;
const MAX_CATCHUP_STEPS = 4;

/** Mesmo agendador no servidor e no teste sem sockets; cada passo produz no maximo uma amostra. */
export class TickScheduler {
  private acc = 0;
  private count = 0;
  private dropped = 0;
  private readonly full = new Float64Array(TICK_WINDOW);
  private readonly bots = new Float64Array(TICK_WINDOW);
  private readonly physics = new Float64Array(TICK_WINDOW);
  private readonly parts = { botMs: 0, physicsMs: 0 };
  private peak = 0;
  private peakExpired = false;

  advance(elapsedSeconds: number, rooms: ReadonlyMap<string, Room>): void {
    this.acc += elapsedSeconds;
    let steps = 0;
    while (this.acc >= PHYSICS.dt && steps < MAX_CATCHUP_STEPS) {
      const start = performance.now();
      this.parts.botMs = this.parts.physicsMs = 0;
      let active = false;
      for (const room of rooms.values()) {
        if (room.step(this.parts)) active = true; // nao interromper nas primeiras salas ativas
      }
      this.acc -= PHYSICS.dt;
      steps++;
      if (!active) continue;
      const ms = performance.now() - start;
      const slot = this.count++ % TICK_WINDOW;
      if (ms >= this.peak) { this.peak = ms; this.peakExpired = false; }
      else if (this.full[slot] === this.peak) this.peakExpired = true;
      this.full[slot] = ms;
      this.bots[slot] = this.parts.botMs;
      this.physics[slot] = this.parts.physicsMs;
    }
    if (this.acc >= PHYSICS.dt) {
      for (const room of rooms.values()) {
        if (room.phase !== 'playing') continue;
        this.dropped += Math.floor(this.acc / PHYSICS.dt);
        break;
      }
      this.acc = 0; // o agendador descarta tambem a fracao; so passos inteiros contam
    }
  }

  tickMaxMs(): number {
    // Consulta O(1), exceto se o pico saiu da janela; a varredura nunca atrasa o passo que o substituiu.
    if (this.peakExpired) {
      let max = 0;
      for (const ms of this.full) max = Math.max(max, ms);
      this.peak = max;
      this.peakExpired = false;
    }
    return this.peak;
  }

  stats(): Omit<Stats, 'rooms' | 'dropped'> {
    const n = Math.min(this.count, TICK_WINDOW);
    const full = this.full.slice(0, n).sort();
    const p99 = Math.floor(0.99 * n);
    return {
      ticks: this.count, tickSamples: n, droppedTicks: this.dropped,
      tickP50Ms: full[Math.floor(0.5 * n)] ?? 0, tickP99Ms: full[p99] ?? 0, tickMaxMs: full[n - 1] ?? 0,
      tickBotP99Ms: this.bots.slice(0, n).sort()[p99] ?? 0,
      tickPhysicsP99Ms: this.physics.slice(0, n).sort()[p99] ?? 0,
    };
  }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

export const ROBOTS_TXT = 'User-agent: *\nDisallow: /\n';

/** Landing sem script/estilo inline, cookies ou chamadas de rede. */
const SITE_HEADERS = {
  'cache-control': 'no-cache',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
export const ACCESS_COOKIE = 'septower_k';
/** Convite de uma sala so (login Google ligado). */
export const JOIN_COOKIE = 'septower_j';
const ACCESS_MAX_AGE = 30 * 24 * 3600;
/**
 * Pagina para quem chega sem acesso: nenhum nome, papel ou traco do time, com o visual da landing.
 * Diz que o site esta no ar: "Acesso restrito" sozinho foi lido como queda (2026-12-07).
 */
// /** [decision] texto explica que o servico responde e como entrar · @context relato de "site fora" com /healthz ok e raiz em 401
//  · @reason a pagina so dizia "Acesso restrito", lida como queda · @impact segue 401, sem nomes; so o texto muda */
const deniedPage = (template: string | null, googleNext?: string) => renderAccessPage(template, googleNext === undefined
  ? { title: 'Entrar', heading: 'Entre para jogar', lead: 'O septower está no ar, mas só abre com o link de convite.',
    note: 'Abra o link ou escaneie o QR da sala. Se já entrou antes neste aparelho, abra o link original de novo.',
    back: { href: '/', label: 'Voltar ao início' } }
  // Sem nome de dominio na pagina: quem decide quem entra e o servidor.
  : { title: 'Entrar', heading: 'Entre para jogar', lead: 'O septower está no ar. Entre com sua conta Google para abrir a arena ou o controle.',
    googleHref: `${GOOGLE_START}?next=${encodeURIComponent(googleNext)}`,
    note: 'Tem um link de convite ou o QR da sala? Abra o link: ele entra direto.',
    back: { href: '/', label: 'Voltar ao início' } });

/** Molde das paginas de acesso, do build do site; null sem ele (testes, dev sem build). */
function accessTemplate(siteDir: string | null): string | null {
  if (!siteDir) return null;
  try { return readFileSync(join(siteDir, 'acesso.html'), 'utf8'); } catch { return null; }
}

const keyHash = (s: string) => createHash('sha256').update(s).digest();
function sameKey(given: string | null | undefined, want: Buffer): boolean {
  return typeof given === 'string' && given.length > 0 && timingSafeEqual(keyHash(given), want);
}
function cookieValue(req: IncomingMessage, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponentSafe(part.slice(i + 1).trim());
  }
  return null;
}

export function lanUrl(port: number): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return `http://${a.address}:${port}`;
  }
  return `http://localhost:${port}`;
}

function newRoomCode(taken: (c: string) => boolean): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) c += ROOM_CODE_LETTERS[randomInt(ROOM_CODE_LETTERS.length)];
    if (!taken(c)) return c;
  }
}

function serveStatic(root: string, rel: string, res: ServerResponse, headers: Record<string, string> = {}): void {
  let file = normalize(join(root, rel));
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(404).end();
    return;
  }
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    const st = statSync(file);
    const stream = createReadStream(file);
    // Sem isto um EACCES/EISDIR depois do stat vira excecao nao tratada e derruba o servidor.
    stream.on('error', () => { if (res.headersSent) res.destroy(); else res.writeHead(404).end(); });
    stream.once('open', () => {
      res.writeHead(200, { ...headers, 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'content-length': st.size });
      stream.pipe(res);
    });
  } catch {
    const msg = rel === '/' || rel === '' ? 'build ausente: rode npm run build\n' : 'not found\n';
    res.writeHead(rel === '/' ? 503 : 404, { 'content-type': 'text/plain; charset=utf-8' }).end(msg);
  }
}

interface Conn {
  /** Convites de sala (?j=) que este socket tem; null = acesso pleno (chave ou sessao). Com convite: so entra ou retoma nessas salas. */
  scope: Set<string> | null;
  /** Pedido do upgrade, para reconferir o acesso na varredura. */
  req: IncomingMessage | null;
  /** Acesso revogado pela varredura: nenhuma mensagem e atendida ate o socket fechar. */
  revoked: boolean;
  ws: WebSocket;
  peer: Peer;
  room: Room | null;
  ip: string;
  tokens: number;
  last: number;
  /** #78: codigos DISTINTOS de watch/join com sala inexistente neste socket (o mesmo QR velho conta 1). */
  guessCodes: Set<string>;
}

/**
 * #78: chave do limitador de palpites. IPv4 (e IPv4 mapeado) como esta; IPv6 pelo /64, porque um
 * cliente recebe um /64 inteiro e trocar de endereco dentro dele nao pode valer uma cota nova.
 */
export function guessKey(ip: string): string {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1]!;
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('%')[0]!.toLowerCase().split('::') as [string, string | undefined];
  const h = head ? head.split(':') : [];
  const t = tail === undefined ? [] : tail ? tail.split(':') : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

export async function startServer(o: ServerOptions): Promise<SeptowerServer> {
  if (o.devGoalHeight !== undefined && !(Number.isFinite(o.devGoalHeight) && o.devGoalHeight > 0)) {
    throw new Error(`devGoalHeight invalido: ${o.devGoalHeight} (precisa ser numero > 0)`);
  }
  await initPhysics();
  const maxRooms = o.maxRooms ?? 8;
  const maxRoomsPerIp = o.maxRoomsPerIp ?? 2;
  const guessFailsPerSocket = o.guessFailsPerSocket ?? 5;
  const guessFailsPerIp = o.guessFailsPerIp ?? 10;
  const guessWindowMs = o.guessWindowMs ?? 60_000;
  const guessMaxIps = o.guessMaxIps ?? 10_000;
  const maxSocketsPerIp = o.maxSocketsPerIp ?? 64;
  const roomIdleMs = o.roomIdleMs ?? 10 * 60_000;
  const burst = o.rateBurst ?? 60;
  const perSec = o.ratePerSec ?? 40;
  const dirs = {
    arena: resolve(o.staticDirs.arena),
    play: resolve(o.staticDirs.play),
    site: o.staticDirs.site ? resolve(o.staticDirs.site) : null,
  };
  const rooms = new Map<string, Room>();
  /** #77: em encerramento nao nasce sala nova; as em curso terminam. */
  let draining = false;
  let closing: Promise<void> | null = null;
  const liveMatches = () => { let n = 0; for (const r of rooms.values()) if (r.live) n++; return n; };
  /** Codigo da sala -> IP de quem criou (teto por IP). */
  const roomIp = new Map<string, string>();
  /** seatToken -> sala + vaga. O token so existe aqui e no celular dono dele. */
  const seatTokens = new Map<string, { room: Room; seat: number }>();
  const scheduler = new TickScheduler();
  const dropped = { bad: 0, rate: 0 };
  // #78: codigo de 4 letras se acha por forca bruta (1.801 palpites/s medidos com 50 sockets). Codigos
  // errados DISTINTOS de watch/join contam por IP (IPv6 por /64): o QR velho repetido por um escritorio
  // inteiro conta 1. Passou do teto, o IP fica bloqueado (1 janela, depois 2, 4... ate 1 h) e todo
  // watch/join dele responde server_full ("tente daqui a pouco") sem olhar a sala: a resposta e igual
  // para codigo certo e errado, entao nao da informacao, e por isso tentativa durante o bloqueio nao conta.
  const guesses = new Map<string, { codes: Set<string>; since: number; until: number; strikes: number }>();
  const socketsPerIp = new Map<string, number>();
  const guessForgotten = (g: { since: number; until: number }, now: number) => now - Math.max(g.until, g.since) >= guessWindowMs * 2;
  const guessLocked = (ip: string) => { const g = guesses.get(guessKey(ip)); return !!g && Date.now() < g.until; };
  function guessFailed(ip: string, code: string): void {
    const now = Date.now();
    const key = guessKey(ip);
    let g = guesses.get(key);
    if (!g || now - g.since >= guessWindowMs) {
      // Janela limpa depois do bloqueio: a reincidencia some so apos uma janela inteira sem bloqueio.
      const strikes = g && !guessForgotten(g, now) ? g.strikes : 0;
      g = { codes: new Set(), since: now, until: g?.until ?? 0, strikes };
      guesses.delete(key); // reinsere no fim: a ordem do Map e a idade para o descarte
      if (guesses.size >= guessMaxIps) guesses.delete(guesses.keys().next().value!);
      guesses.set(key, g);
    }
    g.codes.add(code);
    if (g.codes.size < guessFailsPerIp) return;
    g.until = now + Math.min(3600_000, guessWindowMs * 2 ** g.strikes);
    g.strikes++;
    g.codes.clear();
    g.since = now;
  }
  const publicBase = o.publicUrl?.replace(/\/+$/, '');
  const accessKeyRaw = o.accessKey || undefined;
  const accessKey = accessKeyRaw ? keyHash(accessKeyRaw) : null;
  const accessCookie = (secure: string) =>
    `${ACCESS_COOKIE}=${encodeURIComponent(accessKeyRaw!)}; Path=/; Max-Age=${ACCESS_MAX_AGE}; HttpOnly; SameSite=Lax${secure}`;
  if (o.google && (!accessKey || !publicBase)) throw new Error('login Google exige accessKey e publicUrl');
  const template = accessTemplate(dirs.site);
  const google = o.google && publicBase ? createGoogleAuth(o.google, publicBase, [ACCESS_COOKIE, JOIN_COOKIE], template) : null;
  /** Chave do link ou sessao Google valida: os dois abrem as paginas e o /ws. */
  const allowed = (req: IncomingMessage) => !accessKey || sameKey(cookieValue(req, ACCESS_COOKIE), accessKey) || !!google?.session(req);
  // Convite por sala: com login Google ligado o QR leva um token so daquela sala, nunca a chave global.
  // /** [decision] QR com token por sala quando o login Google esta ligado
  //  · @context revisores (Codex P1, Devin): o QR levava a chave global a quem entrou so pelo Google, e ela vale 30 dias
  //  · @reason tirar o dominio ou vencer a sessao tem de cortar o acesso; o token morre com a sala
  //  · @impact sem login Google nada muda (QR com ?k=); com ele, o QR abre so /play/ e o /ws daquela sala */
  const joinTokens = new Map<string, string>();
  const roomJoinToken = new Map<string, string>();
  /** Convites validos no cookie (ate 4, o mais novo primeiro): trocar de sala nao perde a vaga da anterior. */
  const joinTokensOf = (req: IncomingMessage): string[] =>
    (cookieValue(req, JOIN_COOKIE) ?? '').split('.').filter((t) => joinTokens.has(t));
  const scopeHasRoom = (scope: Set<string>, code: string) => { const t = roomJoinToken.get(code); return t !== undefined && scope.has(t); };
  // Relogio do balde de mensagens: parede no jogo real; tempo do jogo com manualClock (senao o sim, mais rapido que a parede, perde toques).
  let manualMs = 0;
  const clock = o.manualClock ? () => manualMs : () => performance.now();

  const http = createServer((req: IncomingMessage, res: ServerResponse) => {
    // Site de time, nao produto publico: nenhum buscador indexa nem segue links (inclui 404/302/405).
    res.setHeader('x-robots-tag', 'noindex, nofollow');
    // HTTPS so: o navegador nunca mais tenta http:// neste host (Fly ja redireciona; isto fecha o primeiro pedido).
    if (req.headers['x-forwarded-proto'] === 'https') res.setHeader('strict-transport-security', 'max-age=31536000');
    const path = decodeURIComponentSafe((req.url ?? '/').split('?')[0]!);
    if (path === null) { res.writeHead(400).end(); return; }
    // So as acoes do admin e o sair aceitam POST.
    if (req.method !== 'GET' && req.method !== 'HEAD' && !(req.method === 'POST' && google && (path.startsWith('/admin/') || path === GOOGLE_LOGOUT))) {
      res.writeHead(405).end();
      return;
    }
    // Checagem de saude do host (Fly, Docker HEALTHCHECK): so diz que o processo responde.
    if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end('ok\n'); return; }
    // /** [decision] contagem de partidas em curso fora da chave, ao lado do /healthz
    //  · @context #77: cada deploy reiniciava a unica maquina e derrubava as partidas; o job do deploy precisa saber se pode reiniciar
    //  · @reason o runner do GitHub nao tem a chave do time; o numero nao revela sala, codigo, nome nem IP
    //  · @impact deploy.yml espera live=0 antes de trocar a maquina; draining=true enquanto o processo encerra */
    if (path === '/healthz/matches') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(`${JSON.stringify({ live: liveMatches(), draining })}\n`);
      return;
    }
    if (path === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end(ROBOTS_TXT); return; }
    // Arena e controle perguntam se ha conta Google para mostrar "Sair" (204 sem sessao ou sem login Google).
    // Fora do gate de proposito: sem acesso a resposta e so 204. Sem CORS, so a propria origem le o email.
    if (path === GOOGLE_ME) {
      const s = google?.session(req);
      const h = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
      if (s) res.writeHead(200, { ...h, 'content-type': 'application/json' }).end(JSON.stringify({ email: s.email }));
      else res.writeHead(204, h).end();
      return;
    }
    if (accessKey) {
      const raw = req.url ?? '/';
      const q = raw.indexOf('?');
      const params = new URLSearchParams(q < 0 ? '' : raw.slice(q + 1));
      if (sameKey(params.get('k'), accessKey)) {
        // A chave do link vira cookie e sai da barra de endereco; o resto (ex. ?room=) fica.
        params.delete('k');
        const rest = params.toString();
        // So caminho local: //host ou /\host viraria redirect para outro site.
        const here = q < 0 ? raw : raw.slice(0, q);
        const target = /^\/(?![/\\])/.test(here) ? here : '/';
        const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
        res.writeHead(302, {
          'set-cookie': accessCookie(secure),
          location: target + (rest ? `?${rest}` : ''),
          'cache-control': 'no-store',
        }).end();
        return;
      }
      const j = params.get('j');
      if (google && j && joinTokens.has(j)) {
        params.delete('j');
        const keep = [j, ...joinTokensOf(req).filter((t) => t !== j)].slice(0, 4).join('.');
        const rest = params.toString();
        const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
        res.writeHead(302, {
          'set-cookie': `${JOIN_COOKIE}=${keep}; Path=/; Max-Age=${12 * 3600}; HttpOnly; SameSite=Lax${secure}`,
          location: '/play/' + (rest ? `?${rest}` : ''),
          'cache-control': 'no-store',
        }).end();
        return;
      }
      if (google && (path.startsWith(GOOGLE_START) || path === GOOGLE_LOGOUT)) {
        google.handle(req, res, path, params).then((mine) => { if (!mine) res.writeHead(404).end(); }, () => {
          if (res.headersSent) res.destroy(); else res.writeHead(500).end();
        });
        return;
      }
      if (google && (path === '/admin' || path.startsWith('/admin/'))) {
        adminRoute(req, res, path, google);
        return;
      }
      // Raiz e assets da landing são públicos; as rotas do jogo e o WS seguem atrás do gate.
      const sitePublic = dirs.site !== null && (path === '/' || path === '/index.html' || path === '/site-assets' || path.startsWith('/site-assets/'));
      if (!sitePublic && !allowed(req) && !((path === '/play' || path.startsWith('/play/')) && joinTokensOf(req).length > 0)) {
        res.writeHead(401, ACCESS_HEADERS).end(deniedPage(template, google ? raw : undefined));
        return;
      }
    }
    if (path === '/' || path === '/arena') {
      if (path === '/' && dirs.site) return serveStatic(dirs.site, '/', res, SITE_HEADERS);
      res.writeHead(302, { location: '/arena/' }).end();
      return;
    }
    if (path === '/index.html' && dirs.site) return serveStatic(dirs.site, '/index.html', res, SITE_HEADERS);
    if ((path === '/site-assets' || path.startsWith('/site-assets/')) && dirs.site) return serveStatic(dirs.site, path, res, SITE_HEADERS);
    if (path === '/play') { res.writeHead(302, { location: '/play/' + (req.url?.includes('?') ? req.url.slice(req.url.indexOf('?')) : '') }).end(); return; }
    if (path.startsWith('/arena/')) return serveStatic(dirs.arena, path.slice('/arena'.length), res);
    if (path.startsWith('/play/')) return serveStatic(dirs.play, path.slice('/play'.length), res);
    res.writeHead(404).end();
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  /**
   * Reconferencia do acesso de um socket (varredura e fechamento de sala). Sessao que venceu com convite valido
   * da sala em que a pessoa esta: o socket segue, rebaixado a esse convite. Sem nada que cubra: false.
   */
  function stillAllowed(c: Conn): boolean {
    if (!c.req) return true;
    if (c.scope === null) {
      if (allowed(c.req)) return true;
      const t = c.room ? roomJoinToken.get(c.room.code) : undefined;
      // So vaga de jogador rebaixa ao convite; TV/host da sala nao vira convidado (o convite nao da papel de TV).
      if (!t || c.room!.arenas.has(c.peer) || !joinTokensOf(c.req).includes(t)) return false;
      c.scope = new Set([t]);
      return true;
    }
    for (const t of c.scope) if (!joinTokens.has(t)) c.scope.delete(t);
    return c.scope.size > 0 && (!c.room || scopeHasRoom(c.scope, c.room.code));
  }
  const conns = new Map<WebSocket, Conn>();
  /** Corta o socket: para de atender ja (o close do ws ainda deixa mensagens chegarem ate 30 s) e derruba logo depois. */
  function revoke(ws: WebSocket): void {
    const c = conns.get(ws);
    if (c) c.revoked = true;
    ws.close(4003, 'access revoked');
    setTimeout(() => ws.terminate(), 2000).unref();
  }
  http.on('upgrade', (req, socket, head) => {
    if ((req.url ?? '').split('?')[0] !== '/ws') { socket.destroy(); return; }
    const full = allowed(req);
    const tokens = full ? [] : joinTokensOf(req);
    if (!full && tokens.length === 0) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const ip = clientIp(req);
    if ((socketsPerIp.get(ip) ?? 0) >= maxSocketsPerIp) {
      socket.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, ip, full ? null : new Set(tokens), google ? req : null));
  });

  function closeRoom(code: string): boolean {
    const room = rooms.get(code);
    if (!room) return false;
    for (const t of room.tokens()) seatTokens.delete(t);
    const jt = roomJoinToken.get(code);
    if (jt) {
      joinTokens.delete(jt);
      roomJoinToken.delete(code);
      for (const [ws, c] of conns) if (c.scope?.has(jt) && !stillAllowed(c)) revoke(ws);
    }
    room.dispose();
    rooms.delete(code);
    roomIp.delete(code);
    return true;
  }

  function adminRoute(req: IncomingMessage, res: ServerResponse, path: string, g: NonNullable<typeof google>): void {
    const s = g.session(req);
    const html = PAGE_HEADERS;
    if (!s) {
      if (req.method === 'POST') { res.writeHead(401).end(); return; }
      res.writeHead(302, { location: `${GOOGLE_START}?next=${encodeURIComponent('/admin/')}`, 'cache-control': 'no-store' }).end();
      return;
    }
    if (!s.admin) { res.writeHead(403, html).end('<!doctype html><meta charset="utf-8"><p>Esta conta não é admin.</p>\n'); return; }
    if (req.method !== 'POST') {
      if (path !== '/admin' && path !== '/admin/') { res.writeHead(404).end(); return; }
      const now = Date.now();
      res.writeHead(200, html).end(adminHtml({
        email: s.email, base: publicBase!, accessKey: accessKeyRaw, csrf: g.csrf(req),
        rooms: [...rooms.values()].map((r) => ({
          code: r.code, phase: r.phase, players: r.players, connected: r.connected, idleSec: Math.round((now - r.lastActive) / 1000),
        })),
      }));
      return;
    }
    const m = /^\/admin\/rooms\/([A-Z]{1,8})\/close$/.exec(path);
    // Origin do proprio site: um formulario de outro site nao fecha sala nem com o cookie junto.
    const origin = req.headers.origin;
    if (!m || (origin !== undefined && origin !== new URL(publicBase!).origin)) { res.writeHead(403).end(); return; }
    void readForm(req).then((form) => {
      if (!form || !g.csrfOk(req, form.get('csrf'))) { res.writeHead(403).end(); return; }
      if (form.get('confirm') !== 'yes') { res.writeHead(303, { location: '/admin/', 'cache-control': 'no-store' }).end(); return; }
      const closed = closeRoom(m[1]!);
      audit('admin_close_room', { email: s.email, room: m[1], closed });
      res.writeHead(303, { location: '/admin/', 'cache-control': 'no-store' }).end();
    });
  }

  function clientIp(req: IncomingMessage): string {
    const h = o.clientIpHeader ? req.headers[o.clientIpHeader.toLowerCase()] : undefined;
    const v = Array.isArray(h) ? h[0] : h;
    return v?.trim() || req.socket.remoteAddress || '?';
  }

  function onConnection(ws: WebSocket, ip: string, scope: Set<string> | null = null, req: IncomingMessage | null = null): void {
    const peer: Peer = {
      send: (m: ServerMsg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); },
      sendRaw: (d: string) => { if (ws.readyState === ws.OPEN) ws.send(d); },
      close: (code, reason) => ws.close(code, reason),
    };
    const conn: Conn = { ws, peer, room: null, ip, tokens: burst, last: clock(), scope, req, revoked: false, guessCodes: new Set() };
    conns.set(ws, conn);
    socketsPerIp.set(ip, (socketsPerIp.get(ip) ?? 0) + 1);
    ws.on('close', () => {
      conns.delete(ws);
      const n = (socketsPerIp.get(ip) ?? 1) - 1;
      if (n > 0) socketsPerIp.set(ip, n); else socketsPerIp.delete(ip);
    });
    ws.on('message', (data, isBinary) => {
      if (conn.revoked) return;
      const now = clock();
      conn.tokens = Math.min(burst, conn.tokens + ((now - conn.last) / 1000) * perSec);
      conn.last = now;
      if (conn.tokens < 1) { dropped.rate++; return; }
      conn.tokens--;
      const msg = isBinary ? null : parseClientMsg(data.toString());
      if (!msg) { dropped.bad++; peer.send({ t: 'error', code: 'bad_message' }); return; }
      const guess = msg.t === 'watch' || msg.t === 'join';
      const err = guess && !conn.room && guessLocked(conn.ip) ? 'server_full' : route(conn, msg);
      if (err) peer.send({ t: 'error', code: err });
      // Convite (scope) recusado sem consultar sala nenhuma nao e palpite: nao da informacao, nao conta.
      const looked = !conn.scope || (msg.t === 'join' && scopeHasRoom(conn.scope, msg.room));
      if (err === 'no_room' && guess && looked) {
        guessFailed(conn.ip, msg.room);
        conn.guessCodes.add(msg.room);
        if (conn.guessCodes.size >= guessFailsPerSocket) { conn.revoked = true; ws.close(4029, 'too many guesses'); }
      }
    });
    ws.on('close', () => conn.room?.drop(peer));
    ws.on('error', () => ws.terminate());
  }

  function route(conn: Conn, msg: ClientMsg): ReturnType<Room['handle']> {
    const { peer } = conn;
    switch (msg.t) {
      case 'create': {
        if (conn.room) return 'wrong_phase';
        if (conn.scope) return 'no_room';
        if (draining || rooms.size >= maxRooms) return 'server_full';
        let mine = 0;
        for (const ip of roomIp.values()) if (ip === conn.ip) mine++;
        if (mine >= maxRoomsPerIp) return 'server_full';
        const base = publicBase ?? lanUrl(port);
        const code = newRoomCode((c) => rooms.has(c));
        const jt = google ? randomBytes(18).toString('base64url') : null;
        if (jt) { joinTokens.set(jt, code); roomJoinToken.set(code, jt); }
        const room = new Room(code, {
          // O QR leva a chave (ou, com login Google, o convite so desta sala): o celular entra sem mais nada.
          joinUrl: jt ? `${base}/play/?j=${jt}` : `${base}/play/${accessKeyRaw ? `?k=${encodeURIComponent(accessKeyRaw)}` : ''}`,
          botEveryTicks: o.botEveryTicks ?? 90,
          humanBotEveryTicks: o.humanBotEveryTicks ?? 330,
          ...(o.devGoalHeight !== undefined ? { devGoalHeight: o.devGoalHeight } : {}),
          ...(o.matchSeed !== undefined ? { matchSeed: o.matchSeed } : {}),
          draining: () => draining,
          ...(o.onBadTarget ? { onBadTarget: o.onBadTarget } : {}),
        });
        rooms.set(room.code, room);
        roomIp.set(room.code, conn.ip);
        conn.room = room;
        room.addArena(peer);
        return null;
      }
      case 'watch': {
        if (conn.room) return 'wrong_phase';
        // Convite de sala e de celular: nao vira TV nem host da sala.
        if (conn.scope) return 'no_room';
        const room = rooms.get(msg.room);
        if (!room) return 'no_room';
        conn.room = room;
        room.addArena(peer);
        return null;
      }
      case 'join': {
        if (conn.room) return 'wrong_phase';
        if (conn.scope && !scopeHasRoom(conn.scope, msg.room)) return 'no_room';
        const room = rooms.get(msg.room);
        if (!room) return 'no_room';
        const token = randomBytes(18).toString('base64url');
        const seat = room.join(peer, msg.name, token);
        if (typeof seat === 'string') return seat;
        seatTokens.set(token, { room, seat: seat.index });
        conn.room = room;
        peer.send({ t: 'seat', index: seat.index, seatToken: token });
        room.broadcastState();
        return null;
      }
      case 'resume': {
        if (conn.room) return 'wrong_phase';
        const hit = seatTokens.get(msg.seatToken);
        if (!hit || !rooms.has(hit.room.code) || (conn.scope && !scopeHasRoom(conn.scope, hit.room.code))) return 'bad_token';
        const seat = hit.room.resume(peer, hit.seat);
        if (!seat) return 'bad_token';
        conn.room = hit.room;
        peer.send({ t: 'seat', index: seat.index, seatToken: msg.seatToken });
        hit.room.broadcastState();
        hit.room.replayResults(peer);
        return null;
      }
      default:
        if (!conn.room) return 'no_room';
        return conn.room.handle(peer, msg);
    }
  }

  // O tempo ocioso alimenta o acumulador de 120 Hz, nao as amostras de custo.
  let prev = performance.now();
  const loop = o.manualClock ? undefined : setInterval(() => {
    const now = performance.now();
    const elapsed = (now - prev) / 1000;
    prev = now;
    scheduler.advance(elapsed, rooms);
  }, 4);

  const sweep = setInterval(() => {
    const now = Date.now();
    // Mesmo criterio do guessFailed: a reincidencia so some 2 janelas depois do FIM do bloqueio.
    for (const [ip, g] of guesses) if (guessForgotten(g, now)) guesses.delete(ip);
    if (google) for (const [ws, c] of conns) if (!c.revoked && !stillAllowed(c)) revoke(ws);
    for (const [code, room] of rooms) {
      // CA-02: no lobby so celular conta; a TV aberta sozinha nao segura a sala para sempre.
      const busy = room.phase === 'lobby' ? room.players > 0 : room.connected > 0;
      if (busy) { room.lastActive = now; continue; }
      if (now - room.lastActive < roomIdleMs) continue;
      closeRoom(code);
    }
  }, Math.min(30_000, Math.max(50, roomIdleMs / 4)));

  await new Promise<void>((ok) => http.listen(o.port, o.host ?? '0.0.0.0', ok));
  const port = (http.address() as AddressInfo).port;

  return {
    port,
    url: `http://localhost:${port}`,
    tickMaxMs: () => scheduler.tickMaxMs(),
    stats(): Stats {
      return { rooms: rooms.size, dropped: { ...dropped }, ...scheduler.stats() };
    },
    step(ticks = 1) {
      if (!o.manualClock) throw new Error('step() so com manualClock');
      for (let i = 0; i < ticks; i++) { manualMs += PHYSICS.dt * 1000; scheduler.advance(PHYSICS.dt, rooms); }
    },
    liveMatches,
    async drain(maxMs: number) {
      draining = true;
      const deadline = Date.now() + Math.max(0, maxMs);
      while (liveMatches() > 0 && Date.now() < deadline) await new Promise((ok) => setTimeout(ok, Math.min(250, deadline - Date.now())));
      return liveMatches();
    },
    close() {
      // Idempotente: SIGINT durante o dreno e o fim do dreno chamam close() e recebem a mesma promessa.
      closing ??= closeAll();
      return closing;
    },
  };

  async function closeAll(): Promise<void> {
    clearInterval(loop);
    clearInterval(sweep);
    for (const room of rooms.values()) room.dispose(1012, 'server restart');
    rooms.clear();
    // Socket sem sala (tela inicial) tambem recebe 1012, nao 1006.
    for (const c of wss.clients) if (c.readyState === c.OPEN) c.close(1012, 'server restart');
    // Da ~1 s para o quadro de fechamento (1012) chegar antes de cortar; sem isso o cliente ve 1006.
    const open = [...wss.clients].filter((c) => c.readyState !== c.CLOSED);
    await Promise.race([
      Promise.all(open.map((c) => new Promise<void>((ok) => { if (c.readyState === c.CLOSED) ok(); else c.once('close', () => ok()); }))),
      new Promise<void>((ok) => setTimeout(ok, 1000)),
    ]);
    for (const c of wss.clients) c.terminate();
    await new Promise<void>((ok) => wss.close(() => ok()));
    await new Promise<void>((ok) => http.close(() => ok()));
  }
}

function decodeURIComponentSafe(s: string): string | null {
  try { return decodeURIComponent(s); } catch { return null; }
}
