// Cenas fixas sem servidor (screenshot, fps, teste), a partir da fixture do contrato de magia.
// A fixture tem 7 vagas com todos os efeitos e eventos, mas torres de 1 ou 2 corpos. Para medir o pior caso
// (7 torres de 12 m) `towerize` poe uma pilha sintetica embaixo dos corpos da fixture, sem tocar nos outros campos.
import type { ResultRow, RoomState } from '@septower/shared/net';
import type { BodyShape, BodySnapshot, CharacterId, GameEvent, MatchSnapshot, PieceKind, SeatSnapshot } from '@septower/shared/view';
import fixtureJson from '@septower/shared/fixtures/snapshot-7.json';
import { PIECE_CELLS } from './shared.js';

export const FIXTURE = fixtureJson as unknown as MatchSnapshot;

/** Faixas de 2 m: [tipo, x do corpo, y do corpo]. Usa os 3 grupos de material. */
const BANDS: readonly (readonly [PieceKind, number, number][])[] = [
  [['O', -1.5, 0.5], ['O', 0.5, 0.5]],
  [['I', -0.5, 0.5], ['I', -0.5, 1.5]],
  [['T', -0.5, 0.5], ['L', 0.5, 1.5]],
  [['MEGA6', -0.5, 0.5], ['J', 0.5, 1.5]],
  [['NFR8', -1.5, 0.5], ['S', 1, 0.5]],
];

/** Formas da fixture (o servidor mandaria em `shapes`): celulas de PIECE_CELLS pelo tipo. */
export function shapesOf(snap: MatchSnapshot): BodyShape[] {
  return snap.seats.flatMap((s) => s.bodies.map((b) => ({ id: b.id, kind: b.kind, cells: PIECE_CELLS[b.kind] })));
}

/** Par A/B exclusivo da captura do Copiloto. Mesmo O pousado e T ativo; so varia o campo da dica. */
export function copilotoSample(withHint: boolean): MatchSnapshot {
  const rot = { x: 0, y: 0, z: 0, w: 1 };
  const seat: SeatSnapshot = {
    ...FIXTURE.seats[0]!, index: 0, character: 'tavio', effects: [], height: 2,
    bodies: [
      { id: 1, kind: 'O', pos: { x: 0.5, y: 0.5, z: 0 }, rot },
      { id: 2, kind: 'T', pos: { x: 0.5, y: 7.5, z: 0 }, rot },
    ],
  };
  if (withHint) seat.placementHint = { x: -1.5, y: 1.5, z: 0, cells: [[0, -1, 0], [0, 0, 0], [0, 1, 0], [1, 0, 0]] };
  return { tick: FIXTURE.tick, winner: null, events: [], seats: [seat] };
}

/**
 * Em ?demo=magic, alem dos eventos da fixture: 2 supremos light sem flag (solda da Brisa, ROLLBACK do Bento),
 * para a cena mostrar o desenho de cues.ts. Mesma forma de evento que o sim manda.
 */
export function cueEvents(fixture: MatchSnapshot): GameEvent[] {
  const at = (c: CharacterId) => fixture.seats.find((s) => s.character === c)?.index;
  const out: GameEvent[] = [];
  for (const c of ['brisa', 'bento'] as const) {
    const i = at(c);
    if (i !== undefined) out.push({ tick: fixture.tick + 4, type: 'cast', from: i, side: 'light', character: c });
  }
  return out;
}

export interface DemoMatch {
  shapes: BodyShape[];
  snapshot(tick: number, withEvents: boolean): MatchSnapshot;
}

/**
 * Fixture com torres de `height` m: pilha sintetica (ids 100000+) + corpos pousados da fixture em cima
 * + peca ativa da fixture caindo 2 m/s a cada 3 s. Efeitos, magia, vidas e eventos sao os da fixture.
 */
export function towerize(fixture: MatchSnapshot = FIXTURE, height = 12): DemoMatch {
  const shapes = shapesOf(fixture);
  const towers = fixture.seats.map((seat) => {
    const stack: BodySnapshot[] = [];
    let n = 0;
    let y = 0;
    for (let b = seat.index; y + 2 <= height + 0.01; y += 2, b++) {
      for (const [kind, x, dy] of BANDS[b % BANDS.length]!) {
        const id = 100000 + seat.index * 1000 + n++;
        const tilt = 0.012 * Math.sin(id * 1.3) * (y / 4);
        shapes.push({ id, kind, cells: PIECE_CELLS[kind] });
        stack.push({ id, kind, pos: { x: x + tilt * y, y: y + dy - 0.5, z: kind === 'NFR8' ? -0.5 : 0 }, rot: { x: 0, y: 0, z: Math.sin(tilt / 2), w: Math.cos(tilt / 2) } });
      }
    }
    const landed = seat.bodies.slice(0, -1).map((b) => ({ ...b, pos: { ...b.pos, y: b.pos.y + y - 0.5 } }));
    const active = seat.bodies[seat.bodies.length - 1]!;
    const all = [...stack, ...landed];
    const top = all.length ? Math.max(...all.map((b) => b.pos.y)) + 1 : 0;
    return { seat, bodies: all, active, top };
  });
  const extra = cueEvents(fixture);
  return {
    shapes,
    snapshot(tick: number, withEvents: boolean): MatchSnapshot {
      const seats: SeatSnapshot[] = towers.map(({ seat, bodies, active, top }) => {
        const fall = ((tick + seat.index * 40) % 360) / 120;
        const moving: BodySnapshot = { ...active, pos: { ...active.pos, y: top + 6 - fall * 2 } };
        return { ...seat, height: top, bodies: [...bodies, moving] };
      });
      return { tick, winner: fixture.winner, seats, events: withEvents ? [...fixture.events, ...extra] : [] };
    },
  };
}

/**
 * Escalacoes extras para screenshot: a fixture senta 7 dos 24. Cada uma troca so o personagem de algumas vagas, para o
 * pixel-diff desenhar os outros 17: `b` em match-7-datacenter, `c` no lobby, `d` nos resultados.
 */
export const DEMO_CASTS: Readonly<Record<string, Readonly<Record<number, CharacterId>>>> = {
  b: { 0: 'dorval', 1: 'jonas', 2: 'yara', 4: 'tavio', 5: 'dimas' },
  c: { 0: 'nilo', 1: 'lia', 2: 'rita', 3: 'ari', 4: 'vera', 5: 'felix', 6: 'gilda' },
  d: { 0: 'pedro', 1: 'olga', 2: 'mara', 4: 'raul', 5: 'caio' },
};

export function recast(fixture: MatchSnapshot, cast: Readonly<Record<number, CharacterId>>): MatchSnapshot {
  return { ...fixture, seats: fixture.seats.map((s) => ({ ...s, character: cast[s.index] ?? s.character })) };
}

const NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fabio', 'Gabi'];

export function demoRoom(phase: RoomState['phase'], fixture: MatchSnapshot = FIXTURE): RoomState {
  const n = fixture.seats.length;
  return {
    code: 'KXTR',
    phase,
    config: { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 2 },
    joinUrl: 'http://192.168.0.10:8080/play/?room=KXTR',
    seats: fixture.seats.map((s, i) => ({
      index: i, name: i >= n - 2 ? `bot ${i + 1}` : NAMES[i] ?? `jogador ${i + 1}`, character: s.character,
      ready: i % 2 === 0, connected: true, bot: i >= n - 2, matchIndex: phase === 'lobby' ? null : i,
    })),
  };
}

export function demoResults(snap: MatchSnapshot, room: RoomState, winner = 3): { winner: number; rows: ResultRow[] } {
  const rows = snap.seats.map((s) => {
    const info = room.seats.find((x) => x.matchIndex === s.index);
    return {
      matchIndex: s.index, name: info?.name ?? `vaga ${s.index + 1}`, character: s.character, bot: info?.bot ?? false,
      height: s.height, lostBlocks: s.lostBlocks, finished: s.index === winner, eliminated: s.eliminated,
      // Fixture nao tem placar de magia: contagem fixa por vaga so para a tela.
      magicCast: s.index % 3, magicTaken: (s.index + 1) % 2,
    };
  });
  return { winner, rows };
}

/** Altura (m) da torre demo do lobby: baixa, para o palco caber na faixa de baixo da tela. */
export const LOBBY_TOWER_M = 4;
/** Ciclo (ticks) da torre demo: sobe faixa a faixa e recomeca. */
const LOBBY_CYCLE = 1440;

/**
 * Torre demo do lobby (sem servidor e sem fisica): a pilha de `towerize` aparece faixa a faixa, com a peca
 * da vez caindo em cima, uma vaga por pedestal aberto. Mostra a quem chega o que o jogo e.
 * Sem efeitos, eventos e magia: so blocos. `characters` vem da sala (o boneco que o jogador escolheu).
 * `still` (?freeze=1 e prefers-reduced-motion): torre inteira, parada.
 */
export function lobbyDemo(fixture: MatchSnapshot = FIXTURE): { shapes: BodyShape[]; snapshot(tick: number, characters: readonly (CharacterId | null)[], still: boolean): MatchSnapshot } {
  const dm = towerize(fixture, LOBBY_TOWER_M);
  const full = dm.snapshot(fixture.tick, false);
  return {
    shapes: dm.shapes,
    snapshot(tick, characters, still) {
      const n = Math.max(1, characters.length);
      const seats: SeatSnapshot[] = Array.from({ length: n }, (_, i) => {
        const src = full.seats[i % full.seats.length]!;
        const moving = src.bodies[src.bodies.length - 1]!;
        const stack = src.bodies.slice(0, -1).filter((b) => b.pos.y < LOBBY_TOWER_M);
        const phase = still ? 1 : ((tick + i * 170) % LOBBY_CYCLE) / LOBBY_CYCLE;
        const level = phase * (LOBBY_TOWER_M + 1);
        const shown = stack.filter((b) => b.pos.y <= level);
        const top = shown.length ? Math.max(...shown.map((b) => b.pos.y)) + 1 : 0;
        // Peca da vez: cai 4 m ate o topo atual, a cada faixa.
        const drop = still ? 0 : 4 * (1 - (level % 1));
        const piece = { ...moving, pos: { ...moving.pos, y: top + 2 + drop } };
        return { ...src, index: i, character: characters[i] ?? null, effects: [], height: top, bodies: [...shown, piece] };
      });
      return { tick, winner: null, events: [], seats };
    },
  };
}
