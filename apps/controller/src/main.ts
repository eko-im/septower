// Esqueleto do controle: entra na sala (ou retoma pela seatToken) e mostra o estado em texto. Telas vem no round 3.
import { parseServerMsg, type ClientMsg, type RoomState } from '@septower/shared/net';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const TOKEN_KEY = 'septower.seatToken';
const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
const send = (m: ClientMsg) => ws.send(JSON.stringify(m));
let room: RoomState | null = null;
let seat: number | null = null;
let tick: number | null = null;

$<HTMLInputElement>('room').value = new URLSearchParams(location.search).get('room') ?? '';
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  send({ t: 'join', room: $<HTMLInputElement>('room').value.trim().toUpperCase(), name: $<HTMLInputElement>('name').value });
});

const render = () => { $('state').textContent = JSON.stringify({ seat, tick, room }, null, 2); };

ws.addEventListener('open', () => {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) send({ t: 'resume', seatToken: token });
});
ws.addEventListener('close', () => { $('state').textContent = 'desconectado'; });
ws.addEventListener('message', (e) => {
  const m = parseServerMsg(String(e.data));
  if (!m) return;
  if (m.t === 'seat') { seat = m.index; sessionStorage.setItem(TOKEN_KEY, m.seatToken); }
  else if (m.t === 'room') room = m.state;
  else if (m.t === 'self') tick = m.tick;
  else if (m.t === 'error' && m.code === 'bad_token') sessionStorage.removeItem(TOKEN_KEY);
  render();
});
