const tower = document.getElementById('tower');
const statusLine = document.getElementById('status');
const retry = document.getElementById('retry');
const pad = document.getElementById('pad');
const teams = ['P1 · Turquesa', 'P2 · Âmbar'];
const commands = {
  left: { t: 'move', dx: -1, dz: 0 },
  right: { t: 'move', dx: 1, dz: 0 },
  rotate: { t: 'rotate', axis: 'z', dir: 1 },
  hold: { t: 'hold', slot: 0 },
  hard: { t: 'hard' },
};

let socket = null;
let reconnectTimer;
let seat = null;
let phase = null;
let full = false;

function showStatus(text) {
  if (statusLine.textContent !== text) statusLine.textContent = text;
}

function resetSeat() {
  seat = null;
  phase = null;
  pad.disabled = true;
  delete document.body.dataset.seat;
  tower.textContent = 'Sem torre';
}

function connect() {
  clearTimeout(reconnectTimer);
  resetSeat();
  full = false;
  retry.hidden = true;
  showStatus('Conectando à arena…');
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const current = new WebSocket(`${scheme}//${location.host}/ws/play`);
  socket = current;
  current.addEventListener('message', ({ data }) => {
    if (socket !== current || full) return;
    const message = JSON.parse(data);
    if (message.type === 'full') {
      full = true;
      resetSeat();
      showStatus('Sala cheia. Os dois controles estão em uso. Tente novamente quando houver uma vaga.');
      retry.hidden = false;
    } else if (message.type === 'seat' && (message.index === 0 || message.index === 1)) {
      seat = message.index;
      document.body.dataset.seat = String(seat);
      tower.textContent = teams[seat];
      showStatus('Controle conectado. Aguardando a partida…');
    } else if (message.type === 'state' && seat !== null) {
      phase = message.phase;
      pad.disabled = phase !== 'playing';
      switch (phase) {
        case 'waiting': showStatus('Aguardando o segundo controle. Abra /play em outro celular no mesmo Wi-Fi.'); break;
        case 'playing': showStatus('Em jogo. Acompanhe sua torre na tela da arena.'); break;
        case 'paused': showStatus('Partida pausada. Aguardando o outro controle se reconectar.'); break;
        case 'won': showStatus(`${message.winner === seat ? 'Você venceu!' : `${teams[message.winner]} venceu!`} Reinicie a partida na tela da arena.`); break;
      }
    }
  });
  current.addEventListener('close', () => {
    if (socket !== current) return;
    socket = null;
    if (full) return;
    resetSeat();
    showStatus('Sem conexão. Confira o Wi-Fi; a reconexão é automática.');
    reconnectTimer = setTimeout(connect, 1800);
  });
}

pad.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-command]');
  if (!button || pad.disabled || seat === null || phase !== 'playing' || socket?.readyState !== WebSocket.OPEN) return;
  // Um toque, um comando. Nenhum comando é guardado para a próxima conexão.
  socket.send(JSON.stringify(commands[button.dataset.command]));
});
retry.addEventListener('click', connect);
window.addEventListener('pagehide', () => {
  clearTimeout(reconnectTimer);
  const previous = socket;
  socket = null;
  previous?.close();
  resetSeat();
});
window.addEventListener('pageshow', ({ persisted }) => { if (persisted) connect(); });
connect();
