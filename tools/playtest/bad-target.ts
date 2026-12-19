// #159: bad_target de corrida x erro de protocolo no playtest.
// O humano de script tira o alvo do ultimo self (30 Hz). Se a vaga sai (eliminada ou terminou) entre esse self
// e o comando chegar, o servidor responde bad_target, como deve. Isso nao e erro de protocolo.
// A prova e causal, no mesmo socket: o servidor manda o erro na hora em que processa o comando, entao o
// proximo `self` desse socket foi gerado depois da recusa. Vaga que sai da partida nao volta; se o alvo
// ainda esta nesse `self.targets`, ele estava ativo na recusa e a recusa foi errada.
// Recusa sem `self` depois dela (fim da partida) fica sem prova e conta como erro.

export class BadTargetLedger {
  private readonly pending = new Map<string, number[]>();
  stale = 0;
  readonly errors: Record<string, number> = {};

  /** Recusa bad_target recebida pelo cliente `who` para o ultimo dark que ele mandou. */
  reject(who: string, target: number | null): void {
    if (target === null) { this.error(who); return; }
    const list = this.pending.get(who) ?? [];
    list.push(target);
    this.pending.set(who, list);
  }

  /** Cada `self` recebido pelo cliente `who`, na ordem do socket. */
  onSelf(who: string, targets: readonly number[]): void {
    const list = this.pending.get(who);
    if (!list) return;
    this.pending.delete(who);
    for (const t of list) {
      if (targets.includes(t)) this.error(who);
      else this.stale++;
    }
  }

  /** Fim do cenario: recusa sem `self` depois dela nao tem prova de corrida. */
  finish(): void {
    for (const [who, list] of this.pending) for (const _ of list) this.error(who);
    this.pending.clear();
  }

  private error(who: string): void {
    this.errors[`${who}:bad_target`] = (this.errors[`${who}:bad_target`] ?? 0) + 1;
  }
}
