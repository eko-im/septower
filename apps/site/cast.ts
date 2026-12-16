// Elenco da landing: retrato, nome, papel e título de cada personagem, gerado no build a partir do roster.
// /** [decision] HTML estático gerado no build (Vite transformIndexHtml), não script no navegador
//  · @context o dono pediu o perfil de todos os personagens no hero (2026-12-16)
//  · @reason a CSP da landing não permite script inline e o roster é a fonte única; nada é copiado à mão
//  · @impact mudar nome, papel, título ou retrato no roster/avatars muda a landing no próximo build */
import { portraitUrl } from '../../packages/avatars/src/portrait.js';
import { ROSTER } from '../../packages/shared/src/roster.js';

/** Marcadores em index.html trocados no build: faixa de retratos no hero e a grade do elenco. */
export const HERO_CAST_MARKER = '<!-- septower:elenco-hero -->';
export const CAST_MARKER = '<!-- septower:elenco -->';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function castHtml(): string {
  const cards = ROSTER.map((c) => '<li class="cast-card">'
    + `<img src="${esc(portraitUrl(c.id))}" alt="Retrato de ${esc(c.name)}" width="88" height="88" loading="lazy" decoding="async" />`
    + `<strong>${esc(c.name)}</strong><span class="cast-role">${esc(c.role)}</span><span class="cast-title">${esc(c.title)}</span></li>`);
  return `<ul class="cast-list" aria-label="Personagens">${cards.join('')}</ul>`;
}

/** Faixa compacta no hero: só os retratos (decorativos; o texto do link diz o que é) e um link para a grade. */
export function heroCastHtml(): string {
  const faces = ROSTER.map((c) => `<img src="${esc(portraitUrl(c.id))}" alt="" width="40" height="40" decoding="async" />`);
  return `<a class="hero-cast" href="#elenco"><span class="hero-cast-faces" aria-hidden="true">${faces.join('')}</span>`
    + `<span>Conheça os ${ROSTER.length} personagens</span></a>`;
}
