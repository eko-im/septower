import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ROSTER } from '@septower/shared';
import { CAST_MARKER, castHtml, HERO_CAST_MARKER, heroCastHtml } from '../cast.js';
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
    it('não vaza dados pessoais da equipe', () => {
        expect(html).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}|\+55|\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/i);
    });
    it('mostra o elenco inteiro do roster: retrato, nome, papel e título, sem script nem imagem externa', () => {
        expect(html).toContain(CAST_MARKER);
        // A faixa do hero fica dentro do hero e leva para a grade.
        expect(html.indexOf(HERO_CAST_MARKER)).toBeGreaterThan(html.indexOf('class="hero"'));
        expect(html.indexOf(HERO_CAST_MARKER)).toBeLessThan(html.indexOf('id="elenco"'));
        const hero = heroCastHtml();
        expect(hero.match(/<img /g)).toHaveLength(ROSTER.length);
        expect(hero).toContain('href="#elenco"');
        expect(hero).toContain(`Conheça os ${ROSTER.length} personagens`);
        const cast = castHtml();
        expect(cast.match(/<li class="cast-card">/g)).toHaveLength(ROSTER.length);
        for (const c of ROSTER) {
            expect(cast, c.id).toContain(`alt="Retrato de ${c.name}"`);
            expect(cast, c.id).toContain(`<strong>${c.name}</strong>`);
            expect(cast, c.id).toContain(`<span class="cast-role">${c.role}</span>`);
        }
        // Retrato vem do proprio pacote de avatares como data: SVG (a CSP da landing permite img-src data:), nos dois trechos.
        for (const part of [hero, cast]) {
            expect(part.match(/src="data:image\/svg\+xml;charset=utf-8,/g)).toHaveLength(ROSTER.length);
            expect(part).not.toMatch(/<script|https?:\/\/|style="/i);
        }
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
