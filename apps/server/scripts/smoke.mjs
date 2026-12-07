// Fumaca de producao: /healthz 200, WebSocket /ws cria sala, entra 1 controle, inicia e recebe snapshot.
// Uso: node apps/server/scripts/smoke.mjs http://127.0.0.1:8080  (ou https://app.fly.dev)
// Com portao de chave (SEPTOWER_ACCESS_KEY no servidor), passe a mesma chave em SMOKE_ACCESS_KEY:
// o /ws sem o cookie responde 401.
import WebSocket from 'ws';

const base = (process.argv[2] ?? 'http://127.0.0.1:8080').replace(/\/+$/, '');
const fail = (m) => { console.error(`smoke FAIL: ${m}`); process.exit(1); };
// Sem unref: se os sockets fecham antes do snapshot, o timeout ainda segura o processo e falha.
setTimeout(() => fail('timeout 20 s'), 20_000);

const h = await fetch(`${base}/healthz`).catch((e) => fail(`healthz: ${e.message}`));
if (h.status !== 200) fail(`healthz status ${h.status}`);
console.log('healthz 200');

const wsUrl = `${base.replace(/^http/, 'ws')}/ws`;
const key = process.env.SMOKE_ACCESS_KEY;
const wsOpts = key ? { headers: { cookie: `septower_k=${encodeURIComponent(key)}` } } : {};
const open = (url) => new Promise((ok, ko) => { const w = new WebSocket(url, wsOpts); w.once('open', () => ok(w)); w.once('error', ko); });
const arena = await open(wsUrl).catch((e) => fail(`ws: ${e.message}`));
const phone = await open(wsUrl).catch((e) => fail(`ws (controle): ${e.message}`));
const send = (w, m) => w.send(JSON.stringify(m));

arena.on('message', (d) => {
  const m = JSON.parse(d.toString());
  if (m.t === 'room' && m.state.phase === 'lobby' && !phone.joined) {
    phone.joined = true;
    // O joinUrl leva a chave (?k=) quando o portao esta ligado: nunca no log.
    const join = (m.state.joinUrl ?? '').replace(/([?&]k=)[^&#]*/g, '$1<redacted>');
    console.log(`sala ${m.state.code} joinUrl ${join}`.trim());
    send(phone, { t: 'join', room: m.state.code, name: 'smoke' });
  }
  if (m.t === 'room' && m.state.seats?.[0]?.ready && !arena.started) { arena.started = true; send(arena, { t: 'start' }); }
  if (m.t === 'snapshot') { console.log(`snapshot tick ${m.snap?.tick}`); console.log('smoke OK'); process.exit(0); }
});
phone.on('message', (d) => {
  const m = JSON.parse(d.toString());
  if (m.t === 'seat') { send(phone, { t: 'pick', character: 'suleiman' }); send(phone, { t: 'ready', on: true }); }
});
send(arena, { t: 'create' });
