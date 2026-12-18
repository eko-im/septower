// Telas do Playwright e mensagens do /ws: o que os roteiros de tela (eight-screens.ts, campo-virtual.ts) leem da partida.
// Toda espera e por mensagem real do /ws (page.on('websocket')), nunca por relogio.
import type { RoomState, SelfSnapshot, ServerMsg } from '@septower/shared/net';
import type { Cell, GameEvent, SeatSnapshot } from '@septower/shared/view';

/** Teto de cada espera por estado. Passou disso, e falha (nunca "segue assim mesmo"). */
export const WAIT_MS = Number(process.env.E2E_WAIT_MS ?? 60_000);
/** PHYSICS.tickHz (o "." de @septower/shared carrega o Rapier; aqui so tipos). */
export const TICK_HZ = 120;
/** PHYSICS.gridStep: um toque de lado anda 0,5 m. */
export const GRID_STEP = 0.5;
/** Queda acima disto so com SOLTAR (hardDropSpeed 30 m/s; a mais rapida sem ele: 2 x 1,15 x 1,25 x 3 soft = 8,6). */
export const HARD_MIN_MS = 15;
export const shapeKey = (cells: readonly Cell[]) => cells.map((c) => c.join(',')).sort().join(';');

export interface Screen {
  name: string;
  page: any;
  errors: string[];
  /** Mensagens do servidor, na ordem, so desta pagina. */
  msgs: ServerMsg[];
  /** Acorda quem espera por mensagem nova. */
  waiters: Set<() => void>;
}

export function watch(name: string, page: any): Screen {
  const s: Screen = { name, page, errors: [], msgs: [], waiters: new Set() };
  page.on('pageerror', (e: Error) => s.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m: any) => { if (m.type() === 'error') s.errors.push(`console: ${m.text()}`); });
  page.on('websocket', (ws: any) => {
    ws.on('framereceived', (f: { payload: string | Buffer }) => {
      s.msgs.push(JSON.parse(String(f.payload)) as ServerMsg);
      for (const w of s.waiters) w();
    });
  });
  return s;
}

/** Espera ate `pred` valer sobre as mensagens recebidas (checa a cada mensagem nova). */
export function until<T>(s: Screen, what: string, pred: (msgs: ServerMsg[]) => T | undefined | null | false,
  ms = WAIT_MS, signal?: AbortSignal): Promise<T> {
  return new Promise((ok, fail) => {
    signal?.throwIfAborted();
    const dispose = () => {
      s.waiters.delete(tryIt);
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    };
    const cancel = () => { dispose(); fail(signal?.reason); };
    const tryIt = () => {
      const v = pred(s.msgs);
      if (v) { dispose(); ok(v); }
    };
    const timer = setTimeout(() => { dispose(); fail(new Error(`${s.name}: ${what} nao aconteceu em ${ms} ms`)); }, ms);
    signal?.addEventListener('abort', cancel, { once: true });
    s.waiters.add(tryIt);
    tryIt();
  });
}

export const lastOf = <K extends ServerMsg['t']>(msgs: ServerMsg[], t: K): Extract<ServerMsg, { t: K }> | undefined => {
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i]!.t === t) return msgs[i] as Extract<ServerMsg, { t: K }>;
  return undefined;
};
export const roomOf = (s: Screen): RoomState | undefined => lastOf(s.msgs, 'room')?.state;
export const selfOf = (s: Screen): SelfSnapshot | undefined => lastOf(s.msgs, 'self')?.seat;
export const resultsOf = (s: Screen) => lastOf(s.msgs, 'results');
/** Vaga `seat` da partida no ultimo snapshot que a arena recebeu. */
export const seatOf = (arena: Screen, seat: number): SeatSnapshot | undefined => lastOf(arena.msgs, 'snapshot')?.snap.seats.find((x) => x.index === seat);

/** Eventos de jogo que a arena recebeu, com o indice da mensagem (para "depois de X"). */
export function events(arena: Screen, from = 0): GameEvent[] {
  const evs: GameEvent[] = [];
  for (let i = from; i < arena.msgs.length; i++) {
    const m = arena.msgs[i]!;
    if (m.t === 'snapshot') evs.push(...m.snap.events);
  }
  return evs;
}
export function activeBody(s: SeatSnapshot | undefined) {
  if (!s || s.eliminated || s.finished) return undefined;
  return s.bodies.at(s.effects.some((e) => e.id === 'bridge') ? -2 : -1);
}

/**
 * Queda mais rapida (m/s) da peca ativa da vaga `seat` na partida, vista nos snapshots da arena.
 * A peca ativa e o ultimo corpo da vaga (a ponte de Ivo, se houver, vem depois dela) e cai em
 * velocidade fixa (cinematica): so o SOLTAR passa de 15 m/s. Bloco solto caindo no abismo nao conta.
 */
export function fastestActive(arena: Screen, seat: number): number {
  let prev: { tick: number; id: number; y: number } | undefined;
  let max = 0;
  for (const m of arena.msgs) {
    if (m.t !== 'snapshot') continue;
    const b = activeBody(m.snap.seats.find((x) => x.index === seat));
    if (!b) { prev = undefined; continue; }
    if (prev && prev.id === b.id && m.snap.tick > prev.tick) max = Math.max(max, ((prev.y - b.pos.y) / (m.snap.tick - prev.tick)) * TICK_HZ);
    prev = { tick: m.snap.tick, id: b.id, y: b.pos.y };
  }
  return max;
}

/** Forma atual (celulas giradas) do corpo `id`, pela ultima mensagem `shapes` da arena. */
export function shapeOf(arena: Screen, id: number): readonly Cell[] | undefined {
  for (let i = arena.msgs.length - 1; i >= 0; i--) {
    const m = arena.msgs[i]!;
    if (m.t === 'shapes') { const s = m.shapes.find((x) => x.id === id); if (s) return s.cells; }
  }
  return undefined;
}

/**
 * Gira e anda a peca ativa ate o encaixe do Copiloto Heuristico (placementHint, so na vaga do Tavio),
 * pelos mesmos botoes do celular; cada toque espera a arena mostrar o efeito. Sem dica, ou com o toque
 * recusado em 1 s ('missed'), solta onde esta, como o PlacerBot do servidor. 'over' = a partida acabou.
 */
export async function aim(arena: Screen, seat: number, press: (sel: string) => Promise<boolean>, over: () => boolean): Promise<'ready' | 'missed' | 'over'> {
  for (let step = 0; step < 24; step++) {
    if (over()) return 'over';
    const s = seatOf(arena, seat);
    const b = activeBody(s);
    const hint = s?.placementHint;
    const cells = b && shapeOf(arena, b.id);
    if (!b || !hint || !cells) return 'ready';
    const dx = Math.round((hint.x - b.pos.x) / GRID_STEP);
    const turn = shapeKey(cells) !== shapeKey(hint.cells);
    if (!turn && dx === 0) return 'ready';
    const before = `${b.id}|${shapeKey(cells)}|${Math.round(b.pos.x / GRID_STEP)}`;
    if (!(await press(turn ? '#pad-act button[data-action="rotZn"]' : `#pad-move button[data-action="${dx < 0 ? 'left' : 'right'}"]`))) return 'over';
    // Toque recusado (parede, recarga de 8 ticks) em 1 s: solta onde esta, como o PlacerBot. Esperar mais
    // deixava a peca cair sozinha fora do encaixe e a torre do Tavio desabava (#64).
    const took = await until(arena, 'efeito do toque', () => {
      const nb = activeBody(seatOf(arena, seat));
      const nc = nb && shapeOf(arena, nb.id);
      return over() || !nb || !nc || `${nb.id}|${shapeKey(nc)}|${Math.round(nb.pos.x / GRID_STEP)}` !== before;
    }, 1_000).then(() => true, () => false);
    if (!took) return 'missed';
  }
  return 'ready';
}
