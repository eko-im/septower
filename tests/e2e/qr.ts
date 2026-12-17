// Leitura do QR da arena a partir dos pixels (PNG do screenshot) e conferencia do link que ele leva.
// O link decodificado e o que os celulares abrem: nunca o texto do DOM.
import jsqr from 'jsqr';
import type { Rgba } from './png.js';

/** Margem clara que o padrao pede em volta do simbolo: "a four-module wide margin at all sides" (qrcode.com). */
export const QUIET_ZONE_MODULES = 4;

export interface QrRead {
  data: string;
  version: number;
  /** Modulos claros entre o simbolo e o primeiro pixel escuro, medidos no meio de cada lado. */
  quietZone: { left: number; right: number; top: number; bottom: number };
}

const isDark = (img: Rgba, x: number, y: number) => {
  const i = (y * img.width + x) * 4;
  return 0.299 * img.data[i]! + 0.587 * img.data[i + 1]! + 0.114 * img.data[i + 2]! < 128;
};

/** Pixels claros a partir de (x, y), no passo (dx, dy), ate o primeiro escuro ou a borda da imagem. */
function lightRun(img: Rgba, x: number, y: number, dx: number, dy: number): number {
  let n = 0;
  for (let cx = x, cy = y; cx >= 0 && cy >= 0 && cx < img.width && cy < img.height && !isDark(img, cx, cy); cx += dx, cy += dy) n++;
  return n;
}

/** Texto, versao e margem do QR na imagem, ou null se nao houver QR legivel. */
export function readQr(img: Rgba): QrRead | null {
  // jsqr e CommonJS: no ESM do Node (tsx, vitest) o default import e o module.exports, que traz a funcao em `default`.
  const code = jsqr.default(img.data, img.width, img.height);
  if (!code) return null;
  const { topLeftCorner: tl, topRightCorner: tr, bottomLeftCorner: bl, bottomRightCorner: br } = code.location;
  // Cantos externos do simbolo; um modulo mede o lado dividido por 17 + 4 x versao.
  const modulePx = Math.hypot(tr.x - tl.x, tr.y - tl.y) / (17 + 4 * code.version);
  const modules = (px: number) => Math.round((px / modulePx) * 10) / 10;
  return {
    data: code.data,
    version: code.version,
    quietZone: {
      left: modules(lightRun(img, Math.floor((tl.x + bl.x) / 2) - 1, Math.round((tl.y + bl.y) / 2), -1, 0)),
      right: modules(lightRun(img, Math.ceil((tr.x + br.x) / 2), Math.round((tr.y + br.y) / 2), 1, 0)),
      top: modules(lightRun(img, Math.round((tl.x + tr.x) / 2), Math.floor((tl.y + tr.y) / 2) - 1, 0, -1)),
      bottom: modules(lightRun(img, Math.round((bl.x + br.x) / 2), Math.ceil((bl.y + br.y) / 2), 0, 1)),
    },
  };
}

/**
 * Tira de um link ou de um texto qualquer (erro do Playwright, log) o valor do convite (`j`) e da chave (`k`) e o dos
 * cookies do portao (`septower_j`, `septower_k` e a sessao `septower_s`), como no call log de um pedido, que traz os
 * cabecalhos. O valor acaba no primeiro `&`, `#`, `;`, espaco, aspas ou `<>`: o resto do texto fica, e um texto ja
 * limpo passa igual.
 */
export function redact(text: string): string {
  return text.replace(/([?&](?:j|k)=)[^&#\s"'<>]+/g, '$1<redacted>').replace(/(septower_[jks]=)[^;&#\s"'<>]+/g, '$1<redacted>');
}

export interface JoinUrlCheck {
  ok: boolean;
  /** `j`: so o convite desta sala; `k`: leva a chave do time (com ou sem convite); `none`: sem credencial. */
  access: 'j' | 'k' | 'none';
  room: string | null;
  /** Valor do convite (o primeiro `j` nao vazio), para o log e o JSON o esconderem tambem fora do link. */
  invite: string | null;
  problems: string[];
}

/**
 * Confere o link do QR antes de um celular abri-lo: mesma origem da arena, caminho /play/, sala igual a mostrada
 * na TV e um so convite da sala (`?j=`). A chave do time (`?k=`) reprova, sozinha ou junto com o convite, e
 * qualquer outra parte (parametro, usuario e senha, fragmento) tambem: o link so leva o que o servidor poe nele.
 */
export function checkJoinUrl(decoded: string, arenaOrigin: string, roomCode: string): JoinUrlCheck {
  let url: URL;
  try { url = new URL(decoded); } catch { return { ok: false, access: 'none', room: null, invite: null, problems: ['QR nao contem uma URL'] }; }
  const problems: string[] = [];
  if (url.origin !== arenaOrigin) problems.push(`origem ${url.origin} diferente da arena ${arenaOrigin}`);
  if (url.pathname !== '/play/') problems.push(`caminho ${url.pathname} (esperado /play/)`);
  const room = url.searchParams.get('room');
  if (room !== roomCode) problems.push(`sala ${room ?? 'ausente'} (a TV mostra ${roomCode})`);
  const invites = url.searchParams.getAll('j');
  const access = url.searchParams.has('k') ? 'k' : invites.some(Boolean) ? 'j' : 'none';
  if (access === 'k') problems.push('link leva a chave do time (?k=)');
  else if (access === 'none') problems.push('link sem o convite da sala (?j=)');
  else if (invites.length > 1) problems.push(`${invites.length} convites no link (esperado 1)`);
  const extra = [...new Set(url.searchParams.keys())].filter((n) => n !== 'j' && n !== 'k' && n !== 'room');
  if (extra.length) problems.push(`parametro inesperado no link: ${extra.join(', ')}`);
  if (url.username || url.password || url.hash) problems.push('link com usuario, senha ou fragmento');
  return { ok: problems.length === 0, access, room, invite: invites.find(Boolean) ?? null, problems };
}
