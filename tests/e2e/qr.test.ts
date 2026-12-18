// Leitor do QR do campo virtual: PNG -> pixels -> link, sem navegador. O PNG e montado aqui com os cinco
// filtros de linha do formato e dois IDAT, como os encoders dos navegadores gravam.
import { describe, expect, it } from 'vitest';
import { encodePng, render } from './qr-fixture.js';
import { decodePng } from './png.js';
import { checkJoinUrl, readQr, redact } from './qr.js';

const URL_J = 'https://septower.fly.dev/play/?j=AbCdEfGhIjKlMnOpQrStUvWx&room=ABCD';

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
