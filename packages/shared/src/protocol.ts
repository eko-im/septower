/** Comandos de um endpoint /play. Validados na fronteira (servidor). */
export type Command =
  | { t: 'move'; dx: -1 | 0 | 1; dz: -1 | 0 | 1 }
  | { t: 'rotate'; axis: 'x' | 'y' | 'z'; dir: 1 | -1 }
  | { t: 'soft'; on: boolean }
  | { t: 'hard' }
  | { t: 'hold'; slot: number };

const unit = (v: unknown): v is -1 | 0 | 1 => v === -1 || v === 0 || v === 1;

export function parseCommand(raw: unknown): Command | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const o = raw as Record<string, unknown>;
  switch (o.t) {
    case 'move':
      return unit(o.dx) && unit(o.dz) ? { t: 'move', dx: o.dx, dz: o.dz } : null;
    case 'rotate':
      return (o.axis === 'x' || o.axis === 'y' || o.axis === 'z') && (o.dir === 1 || o.dir === -1)
        ? { t: 'rotate', axis: o.axis, dir: o.dir }
        : null;
    case 'soft':
      return typeof o.on === 'boolean' ? { t: 'soft', on: o.on } : null;
    case 'hard':
      return { t: 'hard' };
    case 'hold':
      return Number.isInteger(o.slot) && (o.slot as number) >= 0 && (o.slot as number) < 4
        ? { t: 'hold', slot: o.slot as number }
        : null;
    default:
      return null;
  }
}
