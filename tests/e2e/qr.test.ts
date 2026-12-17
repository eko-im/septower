// Leitor do QR do campo virtual: PNG -> pixels -> link, sem navegador. O PNG e montado aqui com os cinco
// filtros de linha do formato e dois IDAT, como os encoders dos navegadores gravam.
import { crc32, deflateSync } from 'node:zlib';
import qrcode from 'qrcode-generator';
import { describe, expect, it } from 'vitest';
import { decodePng } from './png.js';
import { checkJoinUrl, readQr, redact } from './qr.js';

const URL_J = 'https://septower.fly.dev/play/?j=AbCdEfGhIjKlMnOpQrStUvWx&room=ABCD';
const PANEL = [20, 18, 31];

interface Raster { size: number; channels: 3 | 4; px: Uint8Array }

/** QR com `cell` px por modulo e `margin` px brancos, cercado por `pad` px do painel escuro da TV. */
function render(url: string, cell: number, margin: number, pad: number, channels: 3 | 4): Raster {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const size = 2 * (pad + margin) + n * cell;
  const px = new Uint8Array(size * size * channels);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const qx = x - pad - margin;
      const qy = y - pad - margin;
      const inWhite = x >= pad && y >= pad && x < size - pad && y < size - pad;
      const dark = qx >= 0 && qy >= 0 && qx < n * cell && qy < n * cell && qr.isDark(Math.floor(qy / cell), Math.floor(qx / cell));
      const rgb = !inWhite ? PANEL : dark ? [0, 0, 0] : [255, 255, 255];
      px.set(channels === 4 ? [...rgb, 255] : rgb, (y * size + x) * channels);
    }
  }
  return { size, channels, px };
}

const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};

/** PNG 8 bits (RGB ou RGBA), filtro da linha y = y % 5, dados em dois IDAT. */
function encodePng({ size, channels, px }: Raster): Buffer {
  const stride = size * channels;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    const filter = y % 5;
    raw[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const v = px[y * stride + x]!;
      const a = x >= channels ? px[y * stride + x - channels]! : 0;
      const b = y > 0 ? px[(y - 1) * stride + x]! : 0;
      const c = y > 0 && x >= channels ? px[(y - 1) * stride + x - channels]! : 0;
      const pred = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter]!;
      raw[y * (stride + 1) + 1 + x] = (v - pred) & 0xff;
    }
  }
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  const z = deflateSync(raw);
  const half = Math.floor(z.length / 2);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', z.subarray(0, half)), chunk('IDAT', z.subarray(half)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

describe('QR do campo virtual', () => {
  it('le o link de um PNG com os cinco filtros e mede uma margem estreita', () => {
    // A margem da arena antes do PR #160 (createDataURL(8, 2)): 8 px por modulo, 2 px de margem.
    const img = render(URL_J, 8, 2, 24, 3);
    const png = encodePng(img);
    const decoded = decodePng(png);
    expect(() => decodePng(png.subarray(0, 20))).toThrow('PNG truncado');
    expect(() => decodePng(png.subarray(0, png.length >> 1))).toThrow('PNG truncado');
    expect(decoded.width).toBe(img.size);
    expect(decoded.data[(img.size * 10 + 10) * 4 + 3]).toBe(255);
    const read = readQr(decoded);
    expect(read?.data).toBe(URL_J);
    for (const side of Object.values(read!.quietZone)) expect(side).toBeLessThan(1);
  });

  it('mede quatro modulos com a margem do padrao, a da arena (createDataURL(8, 32) em apps/arena/src/ui.ts)', () => {
    const read = readQr(decodePng(encodePng(render(URL_J, 8, 32, 24, 4))));
    expect(read?.data).toBe(URL_J);
    for (const side of Object.values(read!.quietZone)) {
      expect(side).toBeGreaterThan(3.5);
      expect(side).toBeLessThan(4.5);
    }
  });

  it('so aceita o link da sala com um convite (?j=), sem a chave do time (?k=) nem outras partes', () => {
    const origin = 'https://septower.fly.dev';
    expect(checkJoinUrl(URL_J, origin, 'ABCD')).toMatchObject({ ok: true, access: 'j', room: 'ABCD', invite: 'AbCdEfGhIjKlMnOpQrStUvWx' });
    expect(checkJoinUrl('https://outro.example/play/?j=x&room=ABCD', origin, 'ABCD').problems).toHaveLength(1);
    expect(checkJoinUrl(`${origin}/arena/?j=x&room=ABCD`, origin, 'ABCD').problems).toHaveLength(1);
    expect(checkJoinUrl(`${origin}/play/?j=x&room=WXYZ`, origin, 'ABCD').problems).toHaveLength(1);
    expect(checkJoinUrl(`${origin}/play/?room=ABCD`, origin, 'ABCD')).toMatchObject({ ok: false, access: 'none' });
    expect(checkJoinUrl(`${origin}/play/?j=&room=ABCD`, origin, 'ABCD')).toMatchObject({ ok: false, access: 'none' });
    // A chave do time reprova, sozinha ou junto com o convite: o celular nunca abre esse link.
    expect(checkJoinUrl(`${origin}/play/?k=CHAVE&room=ABCD`, origin, 'ABCD')).toMatchObject({ ok: false, access: 'k' });
    expect(checkJoinUrl(`${origin}/play/?j=x&room=ABCD&k=CHAVE`, origin, 'ABCD')).toMatchObject({ ok: false, access: 'k' });
    expect(checkJoinUrl(`${origin}/play/?j=x&j=y&room=ABCD`, origin, 'ABCD').ok).toBe(false);
    expect(checkJoinUrl(`${origin}/play/?j=x&room=ABCD&next=1`, origin, 'ABCD').ok).toBe(false);
    expect(checkJoinUrl('https://u:p@septower.fly.dev/play/?j=x&room=ABCD', origin, 'ABCD').ok).toBe(false);
    expect(checkJoinUrl(`${origin}/play/?j=x&room=ABCD#k=CHAVE`, origin, 'ABCD').ok).toBe(false);
    expect(checkJoinUrl('sala ABCD', origin, 'ABCD').ok).toBe(false);
  });

  it('tira convite, chave e cookies do portao do link e de um erro do Playwright, sem comer o resto do texto', () => {
    const out = redact('https://septower.fly.dev/play/?k=CHAVE&room=ABCD&j=CONVITE');
    expect(out).not.toMatch(/CHAVE|CONVITE/);
    expect(out).toContain('room=ABCD');
    expect(redact(out)).toBe(out);
    const err = redact('page.goto: net::ERR_ABORTED at https://septower.fly.dev/arena/?k=CHAVE\nCall log:\n  - navigating to "https://septower.fly.dev/arena/?k=CHAVE&engine=webgl"');
    expect(err).not.toContain('CHAVE');
    expect(err).toContain('\nCall log:\n');
    expect(err).toContain('&engine=webgl"');
    // Call log de um pedido do Playwright (APIRequestContext): traz o cabecalho cookie com os valores.
    const call = redact('apiRequestContext.get: Request timed out\nCall log:\n  - → GET https://septower.fly.dev/arena/\n    - cookie: septower_j=CONVITE.OUTRO; septower_k=CHAVE; __Host-septower_s=SESSAO');
    expect(call).not.toMatch(/CONVITE|OUTRO|CHAVE|SESSAO/);
    expect(call).toContain('cookie: septower_j=<redacted>; septower_k=<redacted>; __Host-septower_s=<redacted>');
    expect(call).toContain('GET https://septower.fly.dev/arena/\n');
    expect(redact(call)).toBe(call);
  });
});
