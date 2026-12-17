import { MAX_SEATS } from './constants.js';
const unit = (v) => v === -1 || v === 0 || v === 1;
export function parseCommand(raw) {
    if (typeof raw !== 'object' || raw === null)
        return null;
    const o = raw;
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
            return Number.isInteger(o.slot) && o.slot >= 0 && o.slot < 4
                ? { t: 'hold', slot: o.slot }
                : null;
        case 'magic': {
            // Fronteira: so forma (inteiro 0..6). Rival existente e vivo e checado no Match (review #14).
            const t = o.target;
            const okTarget = Number.isInteger(t) && t >= 0 && t < MAX_SEATS;
            if (o.side === 'dark')
                return okTarget ? { t: 'magic', side: 'dark', target: t } : null;
            if (o.side === 'light')
                return { t: 'magic', side: 'light' }; // alvo ignorado: light e na propria torre
            return null;
        }
        default:
            return null;
    }
}
