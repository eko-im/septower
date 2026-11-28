import qrcode from '/arena/qr-generator.mjs';

const byId = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const players = [0, 1].map(i => ({ seat: byId(`seat${i + 1}`), height: byId(`height${i + 1}`) }));
const phase = byId('phase'), network = byId('network'), restart = byId('restart');
const invite = byId('invite'), interfaces = byId('interface'), qr = byId('qr'), address = byId('address');
const number = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const goal = 12;
let state = null, frame = null, socket, retry = 500, pendingDraw = false;

function requestDraw() {
  if (pendingDraw) return;
  pendingDraw = true;
  requestAnimationFrame(() => { pendingDraw = false; draw(); });
}
function updateHeight(i, height) {
  const text = height === undefined ? '—' : `${number.format(height)} m`;
  if (players[i].height.textContent !== text) players[i].height.textContent = text;
}
function clearFrame() {
  frame = null;
  players.forEach((_, i) => updateHeight(i));
  requestDraw();
}
function showCode(url) {
  if (url === address.textContent) return;
  const code = qrcode(0, 'M');
  code.addData(url);
  code.make();
  qr.src = code.createDataURL(8);
  address.textContent = url;
}
interfaces.addEventListener('change', () => showCode(interfaces.value));

function updateInvite(urls) {
  if (urls.length !== interfaces.length || urls.some((url, i) => interfaces.options[i].value !== url)) {
    const selected = interfaces.value;
    interfaces.replaceChildren(...urls.map(url => new Option(url, url)));
    if (urls.length) interfaces.value = urls.includes(selected) ? selected
      : urls.find(url => new URL(url).origin === location.origin) ?? urls[0];
  }
  invite.hidden = state.players.every(Boolean);
  byId('interface-choice').hidden = urls.length < 2;
  qr.hidden = address.hidden = byId('join-help').hidden = !urls.length;
  byId('no-lan').hidden = !!urls.length;
  if (!invite.hidden && urls.length) showCode(interfaces.value);
}
function showState(next) {
  if (!state || next.phase === 'waiting' || (state.phase === 'won' && next.phase !== 'won')) clearFrame();
  state = next;
  const winner = state.winner;
  const labels = { waiting: 'Aguardando os dois controles', playing: 'Corrida em andamento', paused: 'Pausa · reconecte o controle ausente', won: `Vitória de P${winner + 1}!` };
  phase.textContent = labels[state.phase];
  phase.dataset.winner = state.phase === 'won' ? String(winner) : '';
  restart.hidden = state.phase !== 'won';
  restart.disabled = !state.players.every(Boolean);
  restart.textContent = restart.disabled ? 'Revanche: faltam controles' : 'Jogar revanche';
  players.forEach((p, i) => { p.seat.textContent = state.players[i] ? 'Conectado' : 'Vaga livre'; });
  updateInvite(state.urls);
}
function connect() {
  const url = new URL('/ws/arena', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  socket = new WebSocket(url);
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.type === 'state') {
      retry = 500;
      network.textContent = 'Arena conectada';
      network.dataset.online = '';
      showState(msg);
    } else if (msg.type === 'frame' && state && state.phase !== 'waiting') {
      frame = { seats: msg.snapshot.seats, shapes: new Map(msg.shapes.map(s => [s.id, s.cells])) };
      for (const seat of frame.seats) updateHeight(seat.index, seat.height);
      requestDraw();
    }
  };
  socket.onclose = () => {
    state = null;
    clearFrame();
    restart.hidden = true;
    invite.hidden = true;
    delete phase.dataset.winner;
    delete network.dataset.online;
    network.textContent = 'Reconectando…';
    phase.textContent = 'Arena sem conexão · tentando novamente';
    players.forEach(p => { p.seat.textContent = 'Sem sinal'; });
    setTimeout(connect, retry);
    retry = Math.min(retry * 2, 5000);
  };
}
restart.addEventListener('click', () => {
  if (socket.readyState === WebSocket.OPEN && state?.phase === 'won') socket.send(JSON.stringify({ t: 'restart' }));
});

// Projeção oblíqua: os dois pedestais conservam a mesma escala e a face frontal não deforma.
const skewX = .38, skewY = .22;
const identity = { x: 0, y: 0, z: 0, w: 1 };
function axis(x, y, z) { return { u: x - skewX * z, v: -y + skewY * z, depth: skewX * x + skewY * y + z, x, y }; }
function makeBox({ x, y, z, w }, dimensions, hue, stone) {
  // Colunas da matriz do quaternion: giram tanto o centro local quanto as arestas de cada célula.
  const axes = [axis(1 - 2*(y*y + z*z), 2*(x*y + w*z), 2*(x*z - w*y)),
    axis(2*(x*y - w*z), 1 - 2*(x*x + z*z), 2*(y*z + w*x)),
    axis(2*(x*z + w*y), 2*(y*z - w*x), 1 - 2*(x*x + y*y))];
  const faces = [];
  for (let i = 0; i < 3; i++) {
    const a = axes[i], sign = Math.sign(a.depth);
    if (!sign) continue;
    const j = (i + 1) % 3, k = (i + 2) % 3;
    const center = dimensions[i] * sign / 2, side = dimensions[j] / 2, cap = dimensions[k] / 2;
    const path = new Path2D();
    for (const [n, m] of [[-1,-1], [1,-1], [1,1], [-1,1]]) {
      const u = center * a.u + n * side * axes[j].u + m * cap * axes[k].u;
      const v = center * a.v + n * side * axes[j].v + m * cap * axes[k].v;
      if (n === -1 && m === -1) path.moveTo(u, v); else path.lineTo(u, v);
    }
    path.closePath();
    const light = sign * (a.y * 20 - a.x * 13);
    faces.push({ path, color: `hsl(${hue} ${stone ? 27 : 76}% ${(stone ? 38 : 58) + light}%)` });
  }
  return { axes, faces };
}
const cubeSize = [1, 1, 1];
const base = makeBox(identity, [4, 1, 1], 228, true);
function drawLane(i, left, width, h, scale, floor) {
  const mid = left + width / 2, hue = i === 0 ? 172 : 36;
  ctx.save();
  ctx.beginPath(); ctx.rect(left, 0, width, h); ctx.clip();
  const font = Math.max(11, Math.min(21, h * .034));
  ctx.font = `600 ${font}px ui-monospace, monospace`;
  for (let m = 0; floor - m * scale > font; m += 3) {
    const y = floor - m * scale;
    ctx.strokeStyle = m === goal ? '#dbdcf4' : '#454a64';
    ctx.setLineDash(m === goal ? [7, 6] : []);
    ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(left + width, y); ctx.stroke();
    ctx.fillStyle = m === goal ? '#f0f1ff' : '#bbc1d9';
    ctx.fillText(m === goal ? '12 m · META' : `${m} m`, left + 8, y - 5);
  }
  ctx.setLineDash([]);
  const cubes = [{ u: 0, v: .5, depth: -.5 * skewY, faces: base.faces }];
  const seat = frame?.seats.find(s => s.index === i);
  for (const body of seat?.bodies ?? []) {
    const cells = frame.shapes.get(body.id);
    if (!cells) continue;
    const { axes: [a,b,c], faces } = makeBox(body.rot, cubeSize, hue, false);
    const o = axis(body.pos.x, body.pos.y, body.pos.z);
    for (const [x,y,z] of cells) cubes.push({ u: o.u + a.u*x + b.u*y + c.u*z,
      v: o.v + a.v*x + b.v*y + c.v*z, depth: o.depth + a.depth*x + b.depth*y + c.depth*z, faces });
  }
  cubes.sort((a,b) => a.depth - b.depth);
  ctx.translate(mid, floor); ctx.scale(scale, scale);
  ctx.lineJoin = 'round'; ctx.lineWidth = 1.15 / scale; ctx.strokeStyle = '#1b2637';
  for (const cube of cubes) {
    ctx.save(); ctx.translate(cube.u, cube.v);
    for (const face of cube.faces) { ctx.fillStyle = face.color; ctx.fill(face.path); ctx.stroke(face.path); }
    ctx.restore();
  }
  ctx.restore();
}
function draw() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(width * dpr), h = Math.round(height * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const floor = height * .9;
  let ceiling = goal + 6;
  for (const seat of frame?.seats ?? []) for (const body of seat.bodies) ceiling = Math.max(ceiling, body.pos.y + 3);
  const scale = Math.min(width / 18, floor / ceiling);
  drawLane(0, 0, width / 2, height, scale, floor);
  drawLane(1, width / 2, width / 2, height, scale, floor);
  ctx.fillStyle = '#454a64'; ctx.fillRect(width / 2, 0, 1, height);
}
new ResizeObserver(requestDraw).observe(canvas);
window.addEventListener('resize', requestDraw);
connect();
