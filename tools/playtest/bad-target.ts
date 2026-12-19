// #159: bad_target de corrida x erro de protocolo no playtest.
// O humano de script tira o alvo do ultimo self (30 Hz). Se a vaga sai (eliminada ou terminou) entre esse self
// e o comando chegar, o servidor responde bad_target, como deve. Isso nao e erro de protocolo.
// A prova tem que ser do momento da recusa, nao do fim da partida (no SURVIVAL quase todo alvo sai no fim):
// a recusa e de corrida so se o alvo ja aparece fora no 2o snapshot da arena recebido depois dela.
// O 1o pode ter saido do servidor antes do comando ser processado (sockets diferentes); o 2o, nao.

export interface SeatState { index: number; eliminated: boolean; finished: boolean }

/** Snapshots da arena recebidos depois da recusa ate decidir. */
const SNAPSHOTS_TO_DECIDE = 2;

export class BadTargetLedger {
  private pending: { who: string; target: number | null; seen: number }[] = [];
  stale = 0;
  readonly errors: Record<string, number> = {};

  /** Recusa bad_target recebida pelo cliente `who` para o ultimo dark que ele mandou. */
  reject(who: string, target: number | null): void {
    if (target === null) this.error(who);
    else this.pending.push({ who, target, seen: 0 });
  }

  /** Cada snapshot da arena, na ordem em que chegou. */
  onSnapshot(seats: readonly SeatState[]): void {
    this.pending = this.pending.filter((p) => {
      if (++p.seen < SNAPSHOTS_TO_DECIDE) return true;
      this.decide(p, seats);
      return false;
    });
  }

  /** Fim do cenario: recusa sem 2 snapshots depois dela decide pelo estado final (a partida acabou logo depois). */
  finish(seats: readonly SeatState[]): void {
    for (const p of this.pending) this.decide(p, seats);
    this.pending = [];
  }

  private decide(p: { who: string; target: number | null }, seats: readonly SeatState[]): void {
    const s = seats.find((x) => x.index === p.target);
    if (s && (s.eliminated || s.finished)) this.stale++;
    else this.error(p.who);
  }

  private error(who: string): void {
    this.errors[`${who}:bad_target`] = (this.errors[`${who}:bad_target`] ?? 0) + 1;
  }
}
