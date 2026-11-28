// Tempo entre quadros (requestAnimationFrame), em anel fixo: sem alocar por quadro.
export class FrameMeter {
  private readonly ring: Float64Array;
  private n = 0;
  private last = -1;

  constructor(size = 4096) {
    this.ring = new Float64Array(size);
  }

  frame(nowMs: number): void {
    if (this.last >= 0) this.ring[this.n++ % this.ring.length] = nowMs - this.last;
    this.last = nowMs;
  }

  reset(): void {
    this.n = 0;
    this.last = -1;
  }

  /** Ultimas `count` duracoes (ms), da mais velha para a mais nova. */
  samples(count = this.ring.length): number[] {
    const k = Math.min(count, this.n, this.ring.length);
    const out: number[] = [];
    for (let i = this.n - k; i < this.n; i++) out.push(this.ring[i % this.ring.length]!);
    return out;
  }

  /** p95 do tempo de quadro (ms) nas ultimas `count` amostras. */
  p95(count = 120): number {
    return percentile(this.samples(count), 0.95);
  }

  fps(count = 60): number {
    const s = this.samples(count);
    const sum = s.reduce((a, b) => a + b, 0);
    return sum > 0 ? (1000 * s.length) / sum : 0;
  }
}

export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]!;
}
