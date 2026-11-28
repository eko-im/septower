// Esqueleto da arena: conecta em /ws, cria (ou assiste) a sala e mostra o estado em texto. 3D vem no round 3.
import { isRoomCode, parseServerMsg, type ClientMsg, type RoomState } from '@septower/shared/net';
import type { MatchSnapshot } from '@septower/shared/view';
import qrcode from 'qrcode-generator';

const $ = (id: string) => document.getElementById(id)!;
const watch = new URLSearchParams(location.search).get('room');
const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
let room: RoomState | null = null;
let snap: MatchSnapshot | null = null;

function render(): void {
  if (room) {
    $('code').textContent = room.code;
    const a = $('join') as HTMLAnchorElement;
    if (a.getAttribute('href') !== room.joinUrl) {
      a.href = room.joinUrl;
      a.textContent = room.joinUrl;
      const img = $('qr') as HTMLImageElement;
      const host = a.hostname;
      img.hidden = true;
      if (host !== 'localhost' && host !== '[::1]' && !host.startsWith('127.')) {
        try {
          const qr = qrcode(0, 'M');
          qr.addData(room.joinUrl);
          qr.make();
          img.src = qr.createDataURL(6);
          img.hidden = false;
        } catch { /* O link de entrada continua disponível se exceder a capacidade do QR. */ }
      }
    }
  }
  $('state').textContent = JSON.stringify({ room, tick: snap?.tick ?? null, winner: snap?.winner ?? null }, null, 2);
}

ws.addEventListener('open', () => send(isRoomCode(watch) ? { t: 'watch', room: watch } : { t: 'create' }));
ws.addEventListener('close', () => { $('state').textContent = 'desconectado'; });
ws.addEventListener('message', (e) => {
  const m = parseServerMsg(String(e.data));
  if (!m) return;
  if (m.t === 'room') room = m.state;
  else if (m.t === 'role') $('role').textContent = `(${m.role})`;
  else if (m.t === 'snapshot') snap = m.snap;
  else if (m.t === 'error') console.warn('servidor:', m.code);
  render();
});
