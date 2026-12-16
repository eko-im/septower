// Paginas de acesso (entrar, erro do login, sair) com o visual da landing.
// /** [decision] HTML montado no servidor dentro do molde `acesso.html` do build do site (CSS em /site-assets/, publico)
//  · @context a 401 de /arena/ e /play/ era HTML cru, sem a cara da landing (pedido do dono, 2026-12-16)
//  · @reason sem script e sem estilo inline (CSP 'self'); o molde vem do mesmo build e design tokens da landing
//  · @impact sem o build do site (testes, dev) sai a mesma pagina sem folha de estilo */

/** CSP das paginas de acesso: so a folha do proprio site; sem script, sem moldura, formulario so para o proprio site. */
export const ACCESS_HEADERS = {
  'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
  'x-frame-options': 'DENY', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; style-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

export interface AccessPage {
  title: string;
  heading: string;
  lead: string;
  /** Link de "Entrar com Google" que volta para `next`; ausente sem login Google. */
  googleHref?: string;
  googleLabel?: string;
  /** Formulario de sair (POST com token anti-CSRF). */
  logout?: { action: string; csrf: string };
  /** Texto de ajuda abaixo das acoes. */
  note?: string;
  back?: { href: string; label: string };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Logo "G" do Google (cores da marca, diretrizes do Sign in with Google): arte de terceiro, fora dos tokens do site.
const GOOGLE_G = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true">'
  + '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>'
  + '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>'
  + '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>'
  + '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>'
  + '</svg>';

function body(p: AccessPage): string {
  const actions: string[] = [];
  if (p.googleHref) {
    actions.push(`<a class="google-button" href="${esc(p.googleHref)}">${GOOGLE_G}<span>${esc(p.googleLabel ?? 'Entrar com Google')}</span></a>`);
  }
  if (p.logout) {
    actions.push(`<form method="post" action="${esc(p.logout.action)}"><input type="hidden" name="csrf" value="${esc(p.logout.csrf)}">`
      + '<button class="button primary" type="submit">Sair</button></form>');
  }
  return `<h1>${esc(p.heading)}</h1><p class="lead">${esc(p.lead)}</p>`
    + (actions.length ? `<div class="gate-actions">${actions.join('')}</div>` : '')
    + (p.note ? `<p class="gate-note">${esc(p.note)}</p>` : '')
    + (p.back ? `<p class="gate-back"><a href="${esc(p.back.href)}">${esc(p.back.label)}</a></p>` : '');
}

const FALLBACK = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="robots" content="noindex, nofollow">'
  + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>__SEPTOWER_TITLE__</title>'
  + '<main class="gate">__SEPTOWER_BODY__</main></html>\n';

/** Pagina pronta: molde do build do site (ou o minimo, sem ele) com titulo e corpo escapados. */
export function renderAccessPage(template: string | null, p: AccessPage): string {
  const t = template && template.includes('__SEPTOWER_BODY__') ? template : FALLBACK;
  // Funcao no replace: `$&` e afins no texto nunca viram padrao de substituicao.
  return t.replace('__SEPTOWER_TITLE__', () => esc(`${p.title} · septower`)).replace('__SEPTOWER_BODY__', () => body(p));
}
