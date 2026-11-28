// Interpolacao pura entre os 2 ultimos snapshots, guiada pelo `tick` do servidor (review #26).
import type { MatchSnapshot } from '@septower/shared/view';
import { PHYSICS } from './shared.js';

/** Atraso de exibicao em ticks: 1 intervalo de snapshot (4 ticks = 33 ms) para sempre ter um "depois". */
export const RENDER_DELAY_TICKS = 4;

export class SnapshotBuffer {
  prev: MatchSnapshot | null = null;
  next: MatchSnapshot | null = null;
  /** Relogio local (ms) em que `next` chegou. */
  private nextAt = 0;

  push(snap: MatchSnapshot, nowMs: number): void {
    // Snapshot velho ou repetido (reordenacao nao acontece em TCP, mas reconnect pode repetir).
    if (this.next && snap.tick <= this.next.tick) return;
    this.prev = this.next;
    this.next = snap;
    this.nextAt = nowMs;
  }

  clear(): void {
    this.prev = this.next = null;
  }

  /** Fracao 0..1 entre prev e next para o instante `nowMs`. */
  alpha(nowMs: number): number {
    if (!this.prev || !this.next) return 1;
    const elapsedTicks = ((nowMs - this.nextAt) / 1000) * PHYSICS.tickHz;
    const renderTick = this.next.tick - RENDER_DELAY_TICKS + elapsedTicks;
    return tickAlpha(this.prev.tick, this.next.tick, renderTick);
  }
}

export function tickAlpha(prevTick: number, nextTick: number, renderTick: number): number {
  const span = nextTick - prevTick;
  if (span <= 0) return 1;
  const a = (renderTick - prevTick) / span;
  return a < 0 ? 0 : a > 1 ? 1 : a;
}

export interface Vec3 { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export function lerpVec(a: Vec3, b: Vec3, t: number, out: Vec3): Vec3 {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

/** nlerp pelo caminho curto. Entre snapshots a 30 Hz o giro e pequeno, entao nlerp basta. */
export function nlerpQuat(a: Quat, b: Quat, t: number, out: Quat): Quat {
  const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  const x = a.x + (b.x * s - a.x) * t;
  const y = a.y + (b.y * s - a.y) * t;
  const z = a.z + (b.z * s - a.z) * t;
  const w = a.w + (b.w * s - a.w) * t;
  const len = Math.hypot(x, y, z, w) || 1;
  out.x = x / len;
  out.y = y / len;
  out.z = z / len;
  out.w = w / len;
  return out;
}
