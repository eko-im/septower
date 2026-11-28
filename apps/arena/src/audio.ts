// Sons sintetizados com WebAudio (sem arquivo). O navegador so toca depois de um gesto: unlock() no botao.
export type SoundId = 'land' | 'lost' | 'charge' | 'cast' | 'hit' | 'blocked' | 'win';
export const SOUND_IDS: readonly SoundId[] = ['land', 'lost', 'charge', 'cast', 'hit', 'blocked', 'win'];

interface Tone {
  /** Frequencias (Hz) tocadas em sequencia. */
  notes: readonly number[];
  step: number;
  dur: number;
  type: OscillatorType;
  gain: number;
  /** Desliza a frequencia ate f * slide no fim de cada nota. */
  slide: number;
  noise?: boolean;
}

export const TONES: Readonly<Record<SoundId, Tone>> = {
  land: { notes: [110], step: 0, dur: 0.12, type: 'triangle', gain: 0.35, slide: 0.5, noise: true },
  lost: { notes: [330, 220, 147], step: 0.09, dur: 0.16, type: 'sawtooth', gain: 0.18, slide: 0.8 },
  charge: { notes: [523, 659, 784, 1047], step: 0.06, dur: 0.12, type: 'square', gain: 0.1, slide: 1 },
  cast: { notes: [880], step: 0, dur: 0.35, type: 'sawtooth', gain: 0.14, slide: 0.25 },
  hit: { notes: [196, 98], step: 0.05, dur: 0.25, type: 'square', gain: 0.2, slide: 0.6, noise: true },
  blocked: { notes: [1568, 1568], step: 0.07, dur: 0.1, type: 'sine', gain: 0.15, slide: 0.9 },
  win: { notes: [523, 659, 784, 1047, 1319], step: 0.11, dur: 0.3, type: 'triangle', gain: 0.2, slide: 1 },
};

export class Sfx {
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;
  /** Ultimo toque por som: 7 torres pousando juntas nao viram ruido. */
  private last = new Map<SoundId, number>();
  played = 0;

  get unlocked(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Chamar dentro de um clique. */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      const len = Math.floor(this.ctx.sampleRate * 0.2);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      // Ruido de hash fixo (sem Math.random: replay igual e anti-theater).
      let h = 0x2545f491;
      for (let i = 0; i < len; i++) {
        h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
        d[i] = ((h >>> 0) / 0xffffffff) * 2 - 1;
      }
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  play(id: SoundId): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - (this.last.get(id) ?? -1) < 0.06) return;
    this.last.set(id, now);
    this.played++;
    const t = TONES[id];
    t.notes.forEach((f, i) => {
      const start = now + i * t.step;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = t.type;
      osc.frequency.setValueAtTime(f, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f * t.slide), start + t.dur);
      g.gain.setValueAtTime(t.gain, start);
      g.gain.exponentialRampToValueAtTime(0.0001, start + t.dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + t.dur + 0.02);
    });
    if (t.noise && this.noiseBuf) {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = this.noiseBuf;
      g.gain.setValueAtTime(t.gain * 0.6, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      src.connect(g).connect(ctx.destination);
      src.start(now);
    }
  }
}
