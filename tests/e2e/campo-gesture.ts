import { GRID_STEP, activeBody, roomOf, seatOf, shapeKey, shapeOf, until, type Screen } from './screens.js';

export type Isolation = 'verified' | 'unverified' | 'violated';
export interface Gesture {
  id: number; moved: boolean; turned: boolean; isolation: Isolation; comparisons: number;
}

/** Um gesto completo basta; uma interferência observada nunca pode ser apagada por uma nova tentativa. */
export function isolationOf(gestures: readonly Gesture[]): Isolation {
  if (gestures.some((g) => g.isolation === 'violated')) return 'violated';
  return gestures.some((g) => g.moved && g.turned && g.isolation === 'verified' && g.comparisons > 0)
    ? 'verified' : 'unverified';
}

function piece(arena: Screen, index: number) {
  const body = activeBody(seatOf(arena, index));
  const cells = body && shapeOf(arena, body.id);
  return body && cells && { id: body.id, x: body.pos.x, shape: shapeKey(cells) };
}

/** A TV recebe os efeitos antes de o Appium concluir a sequência. Um pouso não apaga interferência já vista. */
export async function observeGesture(arena: Screen, index: number, other: number | undefined,
  tap: (dir: number) => Promise<void>, signal: AbortSignal): Promise<Gesture> {
  const before = await until(arena, `peça da vaga ${index}`, () => piece(arena, index), 3000, signal);
  const neighbor = other === undefined ? undefined : piece(arena, other);
  const dir = before.x > 0 ? -1 : 1;
  let moved = false, turned = false, landed = false;
  let comparisons = 0, crossed = false, missingAtEffect = false;
  const sample = () => {
    // Só snapshots novos comparam as duas poses no mesmo tick. Nem a referência inicial nem uma
    // mensagem de formas (enviada antes do snapshot correspondente) são amostras independentes.
    if (arena.msgs.at(-1)?.t !== 'snapshot') return;
    const adjacent = other === undefined ? undefined : piece(arena, other);
    const comparable = neighbor !== undefined && adjacent?.id === neighbor.id;
    if (comparable) {
      comparisons++;
      if (adjacent.shape !== neighbor.shape || Math.abs(adjacent.x - neighbor.x) >= GRID_STEP / 2) crossed = true;
    }
    const current = piece(arena, index);
    if (current?.id !== before.id) { landed = true; return; }
    const move = !moved && (current.x - before.x) * dir >= GRID_STEP / 2;
    const turn = !turned && current.shape !== before.shape;
    if ((move || turn) && !comparable) missingAtEffect = true;
    moved ||= move;
    turned ||= turn;
  };
  // Registrar antes do envio. Continuar observando até a resposta do Appium E a prova na TV.
  const listening = new AbortController();
  arena.waiters.add(sample);
  try {
    await Promise.all([
      until(arena, 'efeitos dos toques', () => landed || (moved && turned) || roomOf(arena)?.phase === 'results',
        3000, AbortSignal.any([signal, listening.signal]))
        .catch(() => signal.throwIfAborted()),
      tap(dir),
    ]);
  } finally {
    arena.waiters.delete(sample);
    listening.abort();
  }
  const isolation: Isolation = crossed ? 'violated' : comparisons && !missingAtEffect ? 'verified' : 'unverified';
  return { id: before.id, moved, turned, isolation, comparisons };
}
