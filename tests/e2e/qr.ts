// Leitura do QR da arena a partir dos pixels (PNG do screenshot) e conferencia do link que ele leva.
// O link decodificado e o que os celulares abrem: nunca o texto do DOM.
import jsqrModule from 'jsqr';
import { decodePng } from './png.js';

// jsqr e CommonJS com `exports.default`; no ESM do Node o default import e o module.exports.
const jsQR = ((jsqrModule as unknown as { default?: unknown }).default ?? jsqrModule) as unknown as
  (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null;

/** Texto do QR no PNG, ou null se nao houver QR legivel. */
export function readQr(png: Uint8Array): string | null {
  const img = decodePng(png);
  return jsQR(img.data, img.width, img.height)?.data ?? null;
}

/** Tira o valor de convite (`j`) e de chave (`k`) do link antes de logar ou gravar. */
export function redactUrl(url: string): string {
  return url.replace(/([?&](?:j|k)=)[^&#]*/g, '$1<redacted>');
}

export interface JoinUrlCheck {
  ok: boolean;
  /** `j`: convite so desta sala (login Google ligado); `k`: chave do time; `none`: site aberto. */
  access: 'j' | 'k' | 'none';
  room: string | null;
  problems: string[];
}

/** Confere o link do QR: mesma origem da arena, caminho /play/, sala igual a mostrada na TV e um jeito de passar o portao. */
export function checkJoinUrl(decoded: string, arenaOrigin: string, roomCode: string, gated: boolean): JoinUrlCheck {
  const problems: string[] = [];
  let url: URL;
  try { url = new URL(decoded); } catch { return { ok: false, access: 'none', room: null, problems: ['QR nao contem uma URL'] }; }
  if (url.origin !== arenaOrigin) problems.push(`origem ${url.origin} diferente da arena ${arenaOrigin}`);
  if (url.pathname !== '/play/') problems.push(`caminho ${url.pathname} (esperado /play/)`);
  const room = url.searchParams.get('room');
  if (room !== roomCode) problems.push(`sala ${room ?? 'ausente'} (a TV mostra ${roomCode})`);
  const access = url.searchParams.get('j') ? 'j' : url.searchParams.get('k') ? 'k' : 'none';
  if (gated && access === 'none') problems.push('link sem convite nem chave: o portao barraria o celular');
  return { ok: problems.length === 0, access, room, problems };
}
