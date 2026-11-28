// Cena sintetica fixa (sem servidor) para screenshot, fps e teste.
// shortcut: gerador local ate o fixture de 7 vagas do PR de tipos entrar em packages/shared/fixtures/;
// ai este arquivo so le o fixture.
import type { RoomState, ResultRow } from '@septower/shared/net';
import type { BodyShape, BodySnapshot, MatchSnapshot, SeatSnapshot } from '@septower/shared/view';
import { MAX_SEATS, ROSTER, type Cell, type PieceKind } from './shared.js';

const CELLS: Readonly<Record<PieceKind, readonly Cell[]>> = {
  I: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0]],
  O: [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0]],
  T: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [0, 1, 0]],
  S: [[-1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
  Z: [[-1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]],
  L: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [1, 1, 0]],
  J: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [-1, 1, 0]],
  MEGA6: [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0], [-1, 1, 0], [2, 1, 0]],
};

/** Faixas de 2 m: [tipo, x do corpo, y relativo]. Usa os 3 grupos de material. */
const BANDS: readonly (readonly [PieceKind, number, number][])[] = [
  [['O', -1.5, 0.5], ['O', 0.5, 0.5]],
  [['I', -0.5, 0.5], ['I', -0.5, 1.5]],
  [['T', -0.5, 0.5], ['L', 0.5, 1.5]],
  [['MEGA6', -0.5, 0.5], ['J', 0.5, 1.5]],
  [['S', -0.5, 0.5], ['Z', 0.5, 1.5]],
];

export interface DemoMatch {
  shapes: BodyShape[];
  snapshot(tick: number): MatchSnapshot;
}

/** 7 torres de `height` m (padrao 12) + peca ativa caindo, com marcas de stress e efeitos. */
export function demoMatch(seats = MAX_SEATS, height = 12): DemoMatch {
  const shapes: BodyShape[] = [];
  const towers: BodySnapshot[][] = [];
  for (let s = 0; s < seats; s++) {
    const bodies: BodySnapshot[] = [];
    // Alturas diferentes: a vaga 3 chega a `height`, as outras ficam entre 50% e 95%.
    const h = s === 3 ? height : height * (0.5 + 0.45 * (((s * 37) % 11) / 10));
    let n = 0;
    for (let y = 0, b = s; y + 2 <= h + 0.01; y += 2, b++) {
      for (const [kind, x, dy] of BANDS[b % BANDS.length]!) {
        const id = s * 1000 + n++;
        const tilt = 0.015 * Math.sin(id * 1.3) * (y / 4);
        shapes.push({ id, kind, cells: CELLS[kind] });
        bodies.push({ id, kind, pos: { x: x + tilt * y, y: y + dy - 0.5, z: 0 }, rot: { x: 0, y: 0, z: Math.sin(tilt / 2), w: Math.cos(tilt / 2) } });
      }
    }
    const active = s * 1000 + 999;
    shapes.push({ id: active, kind: 'T', cells: CELLS.T });
    bodies.push({ id: active, kind: 'T', pos: { x: 0, y: 0, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 } });
    towers.push(bodies);
  }
  return {
    shapes,
    snapshot(tick: number): MatchSnapshot {
      const out: SeatSnapshot[] = towers.map((bodies, s) => {
        const top = bodies.length > 1 ? Math.max(...bodies.slice(0, -1).map((b) => b.pos.y)) + 1 : 0;
        const active = bodies[bodies.length - 1]!;
        // Peca ativa desce 2 m/s e volta ao topo a cada 3 s.
        const fall = ((tick + s * 40) % 360) / 120;
        const moved: BodySnapshot = { ...active, pos: { x: 0, y: top + 6 - fall * 2, z: 0 } };
        const character = ROSTER[s % ROSTER.length]!.id;
        const effects = [];
        if (character === 'samuel') effects.push({ id: 'json-terminal', ticksLeft: -1 });
        if (s === 1) effects.push({ id: 'crisis', ticksLeft: 120 });
        // Aurelio na vaga 6 (se houver) ve o stress de 2 blocos da vaga 2.
        if (s === seats - 1) effects.push({ id: 'stress:2003', ticksLeft: 90 }, { id: 'stress:2004', ticksLeft: 90 });
        return {
          index: s, character, lives: null, lostBlocks: s % 3, height: top,
          queue: ['I', 'O', 'T'], holds: [null], finished: false, eliminated: false, lockedTicks: 0, effects,
          bodies: [...bodies.slice(0, -1), moved],
        };
      });
      return { tick, winner: null, seats: out };
    },
  };
}

const NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fabio', 'Gabi'];

export function demoRoom(phase: RoomState['phase'], seats = MAX_SEATS): RoomState {
  return {
    code: 'KXTR',
    phase,
    config: { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 2 },
    joinUrl: 'http://192.168.0.10:8080/play/?room=KXTR',
    seats: Array.from({ length: seats }, (_, i) => ({
      index: i, name: i >= seats - 2 ? `bot ${i + 1}` : NAMES[i]!, character: ROSTER[i % ROSTER.length]!.id,
      ready: i % 2 === 0, connected: true, bot: i >= seats - 2, matchIndex: phase === 'lobby' ? null : i,
    })),
  };
}

export function demoResults(snap: MatchSnapshot, room: RoomState): { winner: number; rows: ResultRow[] } {
  const rows = snap.seats.map((s) => {
    const info = room.seats.find((x) => x.matchIndex === s.index)!;
    return {
      matchIndex: s.index, name: info.name, character: s.character, bot: info.bot,
      height: s.height, lostBlocks: s.lostBlocks, finished: s.index === 3, eliminated: false,
    };
  });
  return { winner: 3, rows };
}
