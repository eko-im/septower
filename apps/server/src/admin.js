const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export function adminHtml(o) {
    const invite = (path) => o.accessKey ? `${o.base}${path}?k=${encodeURIComponent(o.accessKey)}` : `${o.base}${path}`;
    const rows = o.rooms.length === 0
        ? '<tr><td colspan="6">Nenhuma sala viva.</td></tr>'
        : o.rooms.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.phase)}</td><td>${r.players}</td><td>${r.connected}</td><td>${r.idleSec}s</td>`
            // Sem script (CSP default-src 'none'): a confirmacao e a caixa obrigatoria.
            + `<td><form method="post" action="/admin/rooms/${encodeURIComponent(r.code)}/close">`
            + `<input type="hidden" name="csrf" value="${esc(o.csrf)}">`
            + '<label><input type="checkbox" name="confirm" value="yes" required> quem está nela cai</label> <button>Fechar</button></form></td></tr>').join('');
    return '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex, nofollow">'
        + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>septower admin</title>'
        + '<style>body{font:15px system-ui,sans-serif;margin:1.5rem;max-width:56rem}td,th{padding:.3rem .6rem;text-align:left}'
        + 'code{word-break:break-all;background:#8882;padding:.1rem .3rem}table{border-collapse:collapse}tr{border-bottom:1px solid #8884}</style>'
        + `<form method="post" action="/auth/logout"><p>Admin: ${esc(o.email)} · <a href="/arena/">Arena</a> · `
        + `<input type="hidden" name="csrf" value="${esc(o.csrf)}"><button>Sair</button></p></form>`
        + (o.flash ? `<p><strong>${esc(o.flash)}</strong></p>` : '')
        + '<h2>Convite</h2>'
        + `<p>TV (arena): <code>${esc(invite('/arena/'))}</code></p>`
        + `<p>Celular: <code>${esc(invite('/play/'))}</code></p>`
        + '<p>Para invalidar os convites antigos, troque <code>SEPTOWER_ACCESS_KEY</code> nos secrets do Fly.</p>'
        + '<h2>Salas vivas</h2>'
        + '<table><tr><th>Sala</th><th>Fase</th><th>Jogadores</th><th>Conectados</th><th>Ociosa</th><th></th></tr>'
        + rows + '</table>\n';
}
