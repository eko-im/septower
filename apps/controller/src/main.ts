// Controle no celular: entrar (ou retomar pela seatToken), escolher personagem, jogar.
// So envia comandos e desenha o que o servidor manda; nao calcula estado de jogo.
import { parseServerMsg, type ClientMsg, type ResultRow, type RoomState, type SelfSnapshot } from '@septower/shared/net';
import { lockReasons, effectView, traitChips } from './effects.js';
import { diffActions, Edges, enabledActions, keyAction, padActions, repeatIntervalMs, type Action } from './input.js';
import {
  buildCmd, buildJoin, buildMagic, buildPick, buildReady, buildResume, ERROR_TEXT, mySeat, normalizeRoom,
  magicView, screenFor, statusView, takenCharacters, targetOptions, TOKEN_KEY, type Screen, type TargetOption,
} from './messages.js';
import { PHYSICS, resolveModifiers, ROSTER } from './shared.js';
// shortcut: caminho relativo como em ./shared.js (portrait.ts e texto puro, sem Babylon); trocar por '@septower/avatars/portrait' se o controle declarar a dependencia.
import { portraitUrl } from '../../../packages/avatars/src/portrait.js';
import { cardExceptions } from './exceptions.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---- estado recebido ----
let ws: WebSocket | null = null;
let room: RoomState | null = null;
let seatIndex: number | null = null;
let self: SelfSnapshot | null = null;
let results: { winner: number | null; rows: ResultRow[] } | null = null;
let retryMs = 500;
let requestedRoom = normalizeRoom(new URLSearchParams(location.search).get('room'));
let pendingRoom = '';
let resumeToken: string | null = null;

const send = (m: ClientMsg) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };

// ---- aparelho: tudo opcional e sem erro (iOS Safari nao tem vibrate; Wake Lock pede contexto seguro) ----
function buzz(ms: number): void {
  if (typeof navigator.vibrate !== 'function') return;
  try { navigator.vibrate(ms); } catch { /* sem vibracao: segue */ }
}
let wakeLock: WakeLockSentinel | null = null;
function keepAwake(on: boolean): void {
  if (!on) { void wakeLock?.release().catch(() => undefined); wakeLock = null; return; }
  if (wakeLock || !window.isSecureContext || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  navigator.wakeLock.request('screen').then((l) => {
    wakeLock = l;
    l.addEventListener('release', () => { if (wakeLock === l) wakeLock = null; });
  }).catch(() => undefined);
}

// ---- rede ----
function enter(code: string, join?: ClientMsg): void {
  if (!code || pendingRoom || ws?.readyState !== WebSocket.OPEN) return;
  resumeToken = localStorage.getItem(`${TOKEN_KEY}.${code}`);
  const msg = resumeToken ? buildResume(resumeToken) : join;
  if (!msg) return;
  pendingRoom = code;
  send(msg);
}
function connect(): void {
  const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = sock;
  sock.addEventListener('open', () => {
    retryMs = 500;
    setNet(true);
    enter(requestedRoom);
  });
  sock.addEventListener('close', (event) => {
    if (ws !== sock) return;
    setNet(false);
    pendingRoom = '';
    resumeToken = null;
    releaseAll();
    room = null; self = null; seatIndex = null;
    render();
    // 1012: servidor atualizando (deploy, #77); o retry abaixo reconecta quando a maquina nova subir.
    if (event.code === 1012) $('join-msg').textContent = 'Servidor atualizando. Volte à sala quando a TV mostrar o QR de novo.';
    if (event.code === 4001) {
      $('net').textContent = 'desconectado';
      $('join').hidden = true;
      $('join-msg').textContent = 'Vaga aberta em outra aba. Recarregue para retomar aqui.';
      return;
    }
    // 4003: acesso revogado (sessao venceu ou a sala do convite fechou). Tentar de novo so daria 401.
    if (event.code === 4003) {
      $('net').textContent = 'desconectado';
      $('join').hidden = true;
      $('join-msg').textContent = 'Seu acesso terminou. Entre de novo ou escaneie o QR da sala.';
      return;
    }
    setTimeout(connect, retryMs);
    retryMs = Math.min(retryMs * 2, 5000);
  });
  sock.addEventListener('message', (e) => onMessage(String(e.data)));
}

function onMessage(raw: string): void {
  const m = parseServerMsg(raw);
  if (!m) return;
  switch (m.t) {
    case 'seat':
      seatIndex = m.index;
      if (pendingRoom) {
        requestedRoom = pendingRoom;
        localStorage.setItem(`${TOKEN_KEY}.${requestedRoom}`, m.seatToken);
        const url = new URL(location.href);
        url.searchParams.set('room', requestedRoom);
        history.replaceState(null, '', url);
        if (resumeToken) send(buildCmd({ t: 'soft', on: false }));
      }
      pendingRoom = '';
      resumeToken = null;
      break;
    case 'room':
      if (room && room.code !== m.state.code) { closePicker(); self = null; }
      if (room?.phase !== 'playing' && m.state.phase === 'playing') results = null;
      room = m.state;
      if (room.phase !== 'playing') self = null;
      break;
    case 'self': {
      const lostLife = self && m.seat.lives !== null && self.lives !== null && m.seat.lives < self.lives;
      const before = self ? lockReasons(self, PHYSICS.tickHz).length : 0;
      const locked = lockReasons(m.seat, PHYSICS.tickHz).length > before;
      if (lostLife) buzz(150);
      else if (locked) buzz(60);
      self = m.seat;
      break;
    }
    case 'results':
      results = { winner: m.winner, rows: m.rows };
      break;
    case 'error':
      if (m.code === 'bad_token' && resumeToken && localStorage.getItem(`${TOKEN_KEY}.${pendingRoom}`) === resumeToken) {
        localStorage.removeItem(`${TOKEN_KEY}.${pendingRoom}`);
      }
      pendingRoom = '';
      resumeToken = null;
      showMsg(ERROR_TEXT[m.code] ?? m.code);
      break;
    default:
      return;
  }
  render();
}

function setNet(on: boolean): void {
  const n = $('net');
  n.textContent = on ? 'conectado' : 'reconectando...';
  n.classList.toggle('off', !on);
}

function showMsg(text: string): void {
  const screen = screenFor(room, seatIndex);
  const id = screen === 'pick' ? 'pick-msg' : screen === 'play' ? 'play-msg' : 'join-msg';
  $(id).textContent = text;
  setTimeout(() => { if ($(id).textContent === text) $(id).textContent = ''; }, 4000);
}

// ---- tela: entrar ----
$<HTMLInputElement>('room').value = requestedRoom;
$<HTMLInputElement>('name').value = localStorage.getItem('septower.name') ?? '';
$('join').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $<HTMLInputElement>('name').value;
  const code = normalizeRoom($<HTMLInputElement>('room').value);
  const msg = buildJoin(code, name);
  if (!msg) { $('join-msg').textContent = 'sala de 4 letras e nome de 1 a 16 caracteres'; return; }
  localStorage.setItem('septower.name', name.trim());
  enter(code, msg);
});

// ---- tela: escolher personagem ----
function textNode(tag: string, text: string, className = ''): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}
const cards = new Map<string, HTMLButtonElement>();
for (const c of ROSTER) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'card';
  const face = document.createElement('img');
  face.src = portraitUrl(c.id);
  face.alt = '';
  face.className = 'portrait';
  face.width = face.height = 72;
  face.style.justifySelf = 'center';
  b.append(face);
  const who = textNode('div', `${c.name} `, 'who');
  who.append(textNode('small', c.role));
  b.append(who, textNode('div', c.title, 'title'));
  if (c.flavor) b.append(textNode('div', c.flavor, 'flavor'));
  const ability = (label: string, a: { name: string; text: string }) => {
    const row = textNode('div', '', 'ab');
    row.append(textNode('b', `${label}: ${a.name}.`), ` ${a.text}`);
    b.append(row);
  };
  ability('Passiva', c.passive);
  ability('Suprema', c.supreme);
  ability('Limitação na arena', c.deficiency);
  // Regra de modo e dificuldade que muda o efeito (rules.ts): o card avisa.
  for (const note of cardExceptions(c.id)) {
    const row = textNode('div', '', 'ab exc');
    row.append(textNode('b', 'Exceção:'), ` ${note}`);
    b.append(row);
  }
  const taken = textNode('div', 'ja escolhido', 'taken');
  taken.hidden = true;
  b.append(taken);
  b.addEventListener('click', () => send(buildPick(c.id)));
  cards.set(c.id, b);
  $('cards').append(b);
}
$('ready').addEventListener('click', () => send(buildReady(!mySeat(room, seatIndex)?.ready)));

function renderPick(): void {
  const me = mySeat(room, seatIndex)!;
  const taken = takenCharacters(room, seatIndex);
  $('pick-room').textContent = `sala ${room!.code}`;
  $('pick-me').textContent = me.name;
  for (const [id, b] of cards) {
    const isTaken = taken.has(id as never);
    b.disabled = isTaken || me.ready;
    b.classList.toggle('mine', me.character === id);
    (b.querySelector('.taken') as HTMLElement).hidden = !isTaken;
  }
  const r = $<HTMLButtonElement>('ready');
  r.disabled = !me.character;
  r.classList.toggle('on', me.ready);
  r.textContent = me.ready ? 'pronto! (tocar para cancelar)' : 'pronto';
}

// ---- tela: jogar ----
const LABELS: Record<Action, string> = {
  left: '◀', right: '▶', forward: '▲ frente', back: '▼ tras',
  rotZp: '⟲ Z', rotZn: '⟳ Z', rotYp: '⟲ Y', rotYn: '⟳ Y', rotXp: '⟲ X', rotXn: '⟳ X',
  soft: 'descer', hard: 'SOLTAR', hold0: 'hold', hold1: 'hold 2',
};
const MOVE_ORDER: Action[] = ['forward', 'back', 'left', 'right'];
const ACT_ORDER: Action[] = ['rotZn', 'rotZp', 'hold0', 'rotYn', 'rotYp', 'hold1', 'rotXn', 'rotXp', 'soft', 'hard'];
const edges = new Edges();
let padKey = '';
const buttons = new Map<Action, HTMLButtonElement>();

function buildPad(): void {
  const key = `${room!.config.difficulty}:${self?.holds.length ?? 1}:${self?.character ?? ''}`;
  if (key === padKey) return;
  releaseAll();
  padKey = key;
  edges.enabled = enabledActions(room!.config.difficulty, self?.holds.length ?? 1);
  edges.repeatMs = repeatIntervalMs(self?.character ?? null);
  buttons.clear();
  const fill = (el: HTMLElement, order: Action[]) => {
    el.replaceChildren();
    for (const a of order) {
      if (!edges.enabled.has(a)) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = LABELS[a];
      b.dataset.action = a;
      if (a === 'hard') b.className = 'hard';
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(a, 'touch'); });
      const up = () => release(a, 'touch');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      buttons.set(a, b);
      el.append(b);
    }
  };
  fill($('pad-move'), MOVE_ORDER);
  fill($('pad-act'), ACT_ORDER);
  // Soltar (o ultimo) ocupa o resto da linha.
  const hard = $('pad-act').querySelector<HTMLElement>('.hard');
  if (hard) hard.style.gridColumn = `span ${3 - (($('pad-act').children.length - 1) % 3)}`;
}

function press(a: Action, src: string): void {
  if (screenFor(room, seatIndex) !== 'play') return;
  const { edge, cmd } = edges.press(a, src, performance.now());
  if (!edge) return;
  buttons.get(a)?.classList.add('down');
  if (cmd) send(buildCmd(cmd));
  if (a === 'hard') buzz(20);
}

function release(a: Action, src: string): void {
  const { edge, cmd } = edges.release(a, src);
  if (!edge) return;
  buttons.get(a)?.classList.remove('down');
  if (cmd) send(buildCmd(cmd));
}

function releaseAll(): void {
  for (const [a, src] of edges.held()) release(a, src);
}

// Direcao segurada: repete o move no ritmo da espera do jogo (Edges.due). Soltar para na hora.
setInterval(() => { for (const cmd of edges.due(performance.now())) send(buildCmd(cmd)); }, 16);

// ---- magia: light na propria torre; dark pede um alvo de self.targets ----
function castLight(): void {
  if (self && magicView(self, PHYSICS.tickHz).canLight) { send(buildMagic('light')); buzz(40); }
}
let pickerRoom: RoomState | null = null;
let pickerOptions: TargetOption[] = [];
function openPicker(): void {
  if (!$('picker').hidden || !self || !magicView(self, PHYSICS.tickHz).canDark) return;
  $('picker').hidden = false;
  renderPicker();
  $('picker-list').querySelector('button')?.focus();
}
function closePicker(): void {
  $('picker').hidden = true;
  pickerRoom = null;
  pickerOptions.length = 0;
}
function castDark(target: number): void {
  if (!self?.targets.includes(target)) return;
  send(buildMagic('dark', target));
  buzz(40);
  closePicker();
}
function renderPicker(): void {
  if ($('picker').hidden) return;
  if (!self?.targets.length) { closePicker(); return; }
  const sameOrder = self.targets.length === pickerOptions.length &&
    self.targets.every((target, i) => target === pickerOptions[i]!.matchIndex);
  if (sameOrder && room === pickerRoom) return;
  const opts = targetOptions(room, self.targets);
  pickerRoom = room;
  if (sameOrder && opts.every((o, i) => o.name === pickerOptions[i]!.name && o.character === pickerOptions[i]!.character)) return;
  pickerOptions = opts;
  const list = $('picker-list');
  list.replaceChildren();
  opts.forEach((o, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.target = String(o.matchIndex);
    b.textContent = `${i + 1}. ${o.name}${o.character ? ` (${o.character})` : ''}`;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); castDark(o.matchIndex); });
    // Teclado e tecnologia assistiva ativam por click, sem pointerdown.
    b.addEventListener('click', (e) => { if (e.detail === 0) castDark(o.matchIndex); });
    list.append(b);
  });
}
$('magic-light').addEventListener('pointerdown', (e) => { e.preventDefault(); castLight(); });
$('magic-dark').addEventListener('pointerdown', (e) => { e.preventDefault(); openPicker(); });
$('picker-cancel').addEventListener('pointerdown', (e) => { e.preventDefault(); closePicker(); });

/** Teclas de magia: M = light, N = abre o seletor; 1..7 escolhe; Esc fecha. */
function magicKey(code: string): boolean {
  if (!$('picker').hidden) {
    if (code === 'Escape') { closePicker(); return true; }
    const n = /^Digit([1-7])$/.exec(code);
    const t = n && self ? self.targets[Number(n[1]) - 1] : undefined;
    if (t !== undefined) { castDark(t); return true; }
  }
  if (code === 'KeyM') { castLight(); return true; }
  if (code === 'KeyN') { openPicker(); return true; }
  return false;
}

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.target instanceof HTMLInputElement) return;
  if (e.code === 'Space' && e.target instanceof HTMLElement && e.target.closest('#picker-list button')) return;
  if (screenFor(room, seatIndex) === 'play' && magicKey(e.code)) { e.preventDefault(); return; }
  const a = keyAction(e.code);
  if (!a || screenFor(room, seatIndex) !== 'play') return;
  e.preventDefault();
  press(a, `key:${e.code}`);
});
window.addEventListener('keyup', (e) => { const a = keyAction(e.code); if (a) release(a, `key:${e.code}`); });
window.addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') releaseAll();
  else keepAwake(screenFor(room, seatIndex) === 'play');
});
document.addEventListener('contextmenu', (e) => { if (screenFor(room, seatIndex) === 'play') e.preventDefault(); });

// Gamepad API: le os controles a cada quadro so enquanto ha algum ligado.
const padPrev = new Map<number, Set<Action>>();
let padLoop = 0;
function pollPads(): void {
  padLoop = 0;
  const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
  let any = false;
  for (const p of pads) {
    if (!p) continue;
    any = true;
    const next = padActions(p.buttons.map((b) => b.pressed), p.axes);
    const { down, up } = diffActions(padPrev.get(p.index) ?? new Set(), next);
    for (const a of up) release(a, `pad:${p.index}`);
    for (const a of down) press(a, `pad:${p.index}`);
    padPrev.set(p.index, next);
  }
  if (any) padLoop = requestAnimationFrame(pollPads);
}
window.addEventListener('gamepadconnected', () => { if (!padLoop) padLoop = requestAnimationFrame(pollPads); });
window.addEventListener('gamepaddisconnected', (e) => {
  for (const a of padPrev.get(e.gamepad.index) ?? []) release(a, `pad:${e.gamepad.index}`);
  padPrev.delete(e.gamepad.index);
});

function renderStatus(): void {
  const el = $('status');
  if (!self) { el.textContent = 'esperando a arena...'; document.body.classList.remove('json-terminal', 'low-contrast'); return; }
  const v = statusView(self);
  const mv = magicView(self, PHYSICS.tickHz);
  const locks = lockReasons(self, PHYSICS.tickHz);
  document.body.classList.toggle('locked', locks.length > 0);
  document.body.classList.toggle('json-terminal', v.jsonTerminal);
  document.body.classList.toggle('low-contrast', v.lowContrast);
  $<HTMLButtonElement>('magic-light').disabled = !mv.canLight;
  $<HTMLButtonElement>('magic-dark').disabled = !mv.canDark;
  $('magic-light').hidden = self.character === 'dorval';
  renderPicker();
  const charge = mv.charge >= 1 ? 'magia pronta'
    : mv.cooldownSeconds > 0 ? `recarga ${mv.cooldownSeconds} s` : `carga ${mv.progress}/${mv.perCharge}`;
  const queue = v.fakePreview ? v.queue.map(() => '?') : v.queue;
  const traits = traitChips(resolveModifiers(self.character));
  if (v.jsonTerminal) {
    el.textContent = JSON.stringify({
      queue, holds: v.holds, lives: v.lives ?? 'Infinity', height: Number(v.height.toFixed(1)),
      magic: charge, shield: mv.shield, locked: locks.map((l) => l.text), effects: v.effects, traits: traits.map((t) => t.text),
    }, null, 1);
    return;
  }
  const pieces = (label: string, keys: readonly (string | null)[]) => {
    const group = textNode('span', label);
    for (const k of keys) group.append(' ', textNode('span', k ?? '·', 'piece'));
    return group;
  };
  const magic = textNode('span', `✦ ${charge}`, mv.charge >= 1 ? 'magic full' : 'magic');
  magic.dataset.magic = '';
  el.replaceChildren(pieces('fila', queue), pieces('hold', v.holds),
    textNode('span', `vidas ${v.lives ?? '∞'}`), textNode('span', `${v.height.toFixed(1)} m`), magic);
  if (mv.shield) {
    const shield = textNode('span', '⛉ escudo', 'fx');
    shield.dataset.shield = '';
    el.append(shield);
  }
  for (const l of locks) {
    const lock = textNode('span', `${l.icon} ${l.text}`, 'lock');
    lock.dataset.lock = l.id;
    el.append(lock);
  }
  if (v.finished) el.append(textNode('span', 'chegou!', 'lock'));
  if (v.eliminated) el.append(textNode('span', 'eliminado', 'lock'));
  for (const fx of v.effects) {
    const e = effectView(fx);
    if (e.blocks) continue;
    const badge = textNode('span', `${e.icon} ${e.text}`, 'fx');
    badge.dataset.effect = fx;
    el.append(badge);
  }
  for (const t of traits) {
    const chip = textNode('span', `${t.icon} ${t.text}`, 'fx trait');
    chip.dataset.trait = t.id;
    el.append(chip);
  }
}

// ---- tela: resultado ----
function renderResults(): void {
  const ol = $('rows');
  ol.replaceChildren();
  for (const r of results?.rows ?? []) {
    const li = document.createElement('li');
    li.textContent = `${r.name}${r.bot ? ' (bot)' : ''} - ${r.height.toFixed(1)} m, perdeu ${r.lostBlocks}`;
    if (r.matchIndex === results?.winner) li.className = 'win';
    ol.append(li);
  }
}

// ---- render ----
let shown: Screen | null = null;
function render(): void {
  const screen = screenFor(room, seatIndex);
  if (screen !== shown) {
    for (const s of ['join', 'pick', 'wait', 'play', 'results'] as const) $(`s-${s}`).hidden = s !== screen;
    if (shown === 'play') releaseAll();
    keepAwake(screen === 'play');
    shown = screen;
  }
  if (screen !== 'play') { document.body.classList.remove('json-terminal', 'low-contrast', 'locked'); closePicker(); }
  if (screen === 'pick') renderPick();
  else if (screen === 'play') { buildPad(); renderStatus(); }
  else if (screen === 'results') renderResults();
}

// Sair: so com conta Google conectada (o convite da sala sozinho nao tem conta para sair). Cancelar volta para esta tela.
void fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' }).then((r) => {
  if (r.status !== 200) return;
  const out = $<HTMLAnchorElement>('logout');
  out.href = `/auth/logout?back=${encodeURIComponent(location.pathname + location.search)}`;
  out.hidden = false;
}, () => {});
render();
connect();
