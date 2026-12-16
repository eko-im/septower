// bad_target no baseline (2 em 54, SURVIVAL): o alvo era escolhido ao entrar na fila do polegar e
// enviado segundos depois, ja eliminado. O servidor recusa certo; o defeito era do harness.
import { Rng, type SelfSnapshot } from '@septower/shared';
import { describe, expect, it } from 'vitest';
import { PROFILES } from './profiles.js';
import { Person, SimClock, Tv, darkTarget } from './sim.js';

/** Polegar no relogio do sim (#91): o toque so sai quando o relogio anda. */
const until = async (clock: SimClock, p: Promise<void>) => { await clock.drain(); await p; };

describe('magia dark do playtest simulado', () => {
  it('darkTarget mira o mais alto entre os alvos validos', () => {
    const snap = { seats: [{ height: 1 }, { height: 9 }, { height: 4 }] } as never;
    expect(darkTarget([0, 2], snap)).toBe(2);
    expect(darkTarget([], snap)).toBeNull();
  });

  it('alvo sai do self na hora do toque, nao de quando entrou na fila', async () => {
    const sent: unknown[] = [];
    const client = { send: (m: unknown) => sent.push(m) } as never;
    const p = { ...PROFILES.strong, darkShare: 1 };
    const clock = new SimClock();
    const person = new Person(client, new Tv(), new Rng(1), p, 'INTERN', 99, false, () => {}, clock);
    const self = (targets: number[]) => ({ index: 0, character: 'brisa', magic: { charge: 1 }, targets }) as unknown as SelfSnapshot;
    person.self = self([1, 2]);
    void person.tap({ t: 'move', dx: 1, dz: 0 }); // ocupa o polegar
    person.cast(); // entra na fila com alvos [1, 2]
    person.self = self([2]); // vaga 1 eliminada antes do toque sair
    await until(clock, person.tap({ t: 'hard' }));
    const magic = sent.map((m) => (m as { cmd: { t: string; target?: number } }).cmd).filter((c) => c.t === 'magic');
    expect(magic).toEqual([{ t: 'magic', side: 'dark', target: 2 }]);
  });

  it('sem alvo valido na hora do toque, nao lanca', async () => {
    const sent: unknown[] = [];
    const client = { send: (m: unknown) => sent.push(m) } as never;
    const clock = new SimClock();
    const person = new Person(client, new Tv(), new Rng(1), { ...PROFILES.strong, darkShare: 1 }, 'INTERN', 99, false, () => {}, clock);
    person.self = { index: 0, character: 'brisa', magic: { charge: 1 }, targets: [1] } as unknown as SelfSnapshot;
    void person.tap({ t: 'move', dx: 1, dz: 0 });
    person.cast();
    person.self = { ...person.self, targets: [] } as SelfSnapshot;
    await until(clock, person.tap({ t: 'hard' }));
    expect(sent.some((m) => (m as { cmd: { t: string } }).cmd.t === 'magic')).toBe(false);
  });
});
