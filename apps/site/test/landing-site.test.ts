import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROSTER } from '@septower/shared';

const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../../site/src/site.css', import.meta.url), 'utf8');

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
    for (const c of ROSTER) expect(html, c.name).not.toContain(c.name);
    expect(html).not.toMatch(/Emilson|Fernando|Frederico|Pablo|Samuel|Rafael|Rose|Lauma|Nelcael|Aur[ée]lio|Rog[ée]rio|Suleiman/i);
    expect(html).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}|\+55|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/i);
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
