import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROSTER } from '@septower/shared';

const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../site/src/site.css', import.meta.url), 'utf8');
/** Sem acento e em minuscula: "Távio" e "TAVIO" viram "tavio". */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Palavra inteira sem \b do JS (que quebra em letra acentuada): vizinho nao pode ser letra nem digito. */
const hasWord = (text: string, word: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${fold(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(fold(text));

describe('landing pública', () => {
  it('tem uma main, um h1, CTAs para as rotas do jogo e nenhuma imagem externa', () => {
    expect(html.match(/<main[ >]/g)).toHaveLength(1);
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toContain('href="/arena/"');
    expect(html).toContain('href="/play/"');
    expect(html).not.toMatch(/<(?:img|script)[^>]+src=["']https?:/i);
    expect(html).not.toMatch(/<link[^>]+href=["']https?:/i);
    expect(html).not.toContain('user-scalable=no');
  });

  it('não vaza nomes de personagens, papéis ou dados da equipe', () => {
    for (const c of ROSTER) expect(hasWord(html, c.name), c.name).toBe(false);
    expect(html).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}|\+55|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/i);
  });

  it('a checagem de nome pega variante acentuada e ignora pedaco de palavra maior', () => {
    expect(hasWord('<p>O Távio chegou</p>', 'Tavio')).toBe(true);
    expect(hasWord('<p>TAVIO.</p>', 'Távio')).toBe(true);
    expect(hasWord('<p>Otavio chegou</p>', 'Tavio')).toBe(false);
    expect(hasWord('<p>Tavios</p>', 'Tavio')).toBe(false);
  });

  it('não fixa a meta variável nem usa termos internos de sala', () => {
    expect(html).not.toMatch(/12\s*m\b|Sexta 18h|FRIDAY_18H/);
    expect(html).not.toContain('hold 2');
  });

  it('respeita movimento reduzido e mantém alvos de toque confortáveis', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/\.button\s*\{[^}]*min-height:\s*3rem/s);
    expect(css).toMatch(/\.brand\s*\{[^}]*min-height:\s*2\.75rem/s);
    expect(css).toContain(':focus-visible');
  });

  it('usa só tokens do design system: nenhuma cor hexadecimal solta no CSS da landing', () => {
    expect(css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
  });
});
