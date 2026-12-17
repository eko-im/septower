import { describe, expect, it } from 'vitest';
import { parseCommand } from '@septower/shared/protocol';
import { commandFor, diffActions, Edges, enabledActions, keyAction, padActions, repeatIntervalMs, type Action } from '../src/input.js';

const ALL: Action[] = ['left', 'right', 'forward', 'back', 'rotXp', 'rotXn', 'rotYp', 'rotYn', 'rotZp', 'rotZn', 'soft', 'hard', 'hold0', 'hold1'];

describe('enabledActions', () => {
  it('2.5D (PLENO) libera so x e giro em z; 1 hold', () => {
    expect([...enabledActions('PLENO', 1)].sort()).toEqual(['hard', 'hold0', 'left', 'right', 'rotZn', 'rotZp', 'soft']);
  });
  it('3D (STAFF) libera z e os 3 eixos; Hugo ganha o 2o hold', () => {
    const a = enabledActions('STAFF', 2);
    for (const x of ALL) expect(a.has(x)).toBe(true);
  });
});

describe('commandFor', () => {
  it('todo aperto vira comando que o servidor aceita', () => {
    for (const a of ALL) {
      const cmd = commandFor(a, true);
      expect(cmd, a).not.toBeNull();
      expect(parseCommand(cmd), a).toEqual(cmd);
    }
  });
  it('soltar so manda algo para o soft drop', () => {
    expect(commandFor('soft', false)).toEqual({ t: 'soft', on: false });
    for (const a of ALL.filter((x) => x !== 'soft')) expect(commandFor(a, false), a).toBeNull();
  });
  it('direcoes', () => {
    expect(commandFor('left', true)).toEqual({ t: 'move', dx: -1, dz: 0 });
    expect(commandFor('back', true)).toEqual({ t: 'move', dx: 0, dz: 1 });
    expect(commandFor('hold1', true)).toEqual({ t: 'hold', slot: 1 });
  });
});

describe('teclado e gamepad', () => {
  it('mapa de teclas', () => {
    expect(keyAction('ArrowLeft')).toBe('left');
    expect(keyAction('Space')).toBe('hard');
    expect(keyAction('ArrowDown')).toBe('soft');
    expect(keyAction('KeyP')).toBeNull();
  });
  it('gamepad: botoes + analogico com zona morta', () => {
    const buttons = Array.from({ length: 17 }, () => false);
    buttons[0] = true; buttons[14] = true;
    expect([...padActions(buttons, [0.3, 0])].sort()).toEqual(['hard', 'left']);
    expect([...padActions([], [0.9, -0.9])].sort()).toEqual(['forward', 'right']);
  });
  it('diffActions acha so as bordas', () => {
    expect(diffActions(new Set<Action>(['left', 'soft']), new Set<Action>(['soft', 'hard']))).toEqual({ down: ['hard'], up: ['left'] });
  });
});

describe('Edges: envia na borda, nunca por quadro', () => {
  /** Simula 2 s segurando esquerda por toque + teclado + gamepad a 60 Hz, com o loop de 16 ms do main.ts. */
  function hold2s(character: Parameters<typeof repeatIntervalMs>[0]) {
    const e = new Edges(enabledActions('STAFF', 1), repeatIntervalMs(character));
    const sent: { t: string }[] = [];
    const out = (cmds: ({ t: string } | null)[]) => { for (const c of cmds) if (c) sent.push(c); };
    out([e.press('left', 'touch', 0).cmd, e.press('left', 'key:ArrowLeft', 0).cmd]);
    let prev = new Set<Action>();
    for (let now = 0; now <= 2000; now += 16) {
      const next = padActions([], [-1, 0]);
      const { down, up } = diffActions(prev, next);
      for (const a of up) out([e.release(a, 'pad:0').cmd]);
      for (const a of down) out([e.press(a, 'pad:0', now).cmd]);
      prev = next;
      out(e.due(now));
    }
    out([e.release('left', 'pad:0').cmd, e.release('left', 'key:ArrowLeft').cmd, e.release('left', 'touch').cmd]);
    const atRelease = sent.length;
    for (let now = 2016; now <= 3000; now += 16) out(e.due(now));
    return { sent, atRelease };
  }
  it('segurar direcional 2 s repete o move: entre 2 e 40 mensagens, so move', () => {
    const { sent } = hold2s(null);
    expect(sent.length).toBeGreaterThanOrEqual(2);
    expect(sent.length).toBeLessThanOrEqual(40);
    expect(sent.every((m) => m.t === 'move')).toBe(true);
  });
  it('soltar para na hora', () => {
    const { sent, atRelease } = hold2s(null);
    expect(sent.length).toBe(atRelease);
  });
  it('ritmo segue a espera do personagem, com teto de 20 msg/s', () => {
    expect(repeatIntervalMs(null)).toBeCloseTo(1000 * 8 / 120);
    expect(repeatIntervalMs('zeno')).toBe(50); // 0,7 x 8 = 6 ticks = 50 ms = 20/s
    expect(repeatIntervalMs('gilda')).toBeCloseTo(1000 * 10 / 120); // 8 x 1,25 = 10 ticks: repete no ritmo da espera de mover
    expect(hold2s('zeno').sent.length).toBeLessThanOrEqual(40);
    for (const c of ['dorval', 'brisa', 'tavio', 'hugo', 'ivo', 'zeno', 'bento', 'otto', 'dimas', 'ciro'] as const) {
      expect(repeatIntervalMs(c), c).toBeGreaterThanOrEqual(50);
    }
  });
  it('repete uma diagonal por intervalo e cancela eixos opostos', () => {
    const e = new Edges(enabledActions('STAFF', 1), 50);
    e.press('left', 'pad', 0);
    e.press('back', 'pad', 16);
    for (const t of [100, 150]) expect(e.due(t)).toEqual([{ t: 'move', dx: -1, dz: 1 }]);
    e.press('right', 'key', 170);
    expect(e.due(200)).toEqual([{ t: 'move', dx: 0, dz: 1 }]);
    e.release('back', 'pad');
    expect(e.due(250)).toEqual([]);
    e.release('left', 'pad');
    expect(e.due(300)).toEqual([{ t: 'move', dx: 1, dz: 0 }]);
  });
  it('aba parada nao gera rajada ao voltar', () => {
    const e = new Edges(enabledActions('PLENO', 1), 70);
    e.press('right', 'touch', 0);
    expect(e.due(100)).toHaveLength(0); // antes de 2 intervalos
    expect(e.due(5000)).toHaveLength(1);
    expect(e.due(5016)).toHaveLength(0);
  });
  it('giro, hold e hard nao repetem', () => {
    const e = new Edges(enabledActions('PLENO', 1), 70);
    e.press('rotZp', 'touch', 0); e.press('hard', 'touch', 0); e.press('soft', 'touch', 0);
    expect(e.due(1000)).toEqual([]);
  });
  it('soft drop: liga no primeiro aperto, desliga no ultimo soltar', () => {
    const e = new Edges(enabledActions('PLENO', 1));
    expect(e.press('soft', 'touch').cmd).toEqual({ t: 'soft', on: true });
    expect(e.press('soft', 'key:ArrowDown').cmd).toBeNull();
    expect(e.release('soft', 'touch').cmd).toBeNull();
    expect(e.release('soft', 'key:ArrowDown').cmd).toEqual({ t: 'soft', on: false });
  });
  it('acao fora da dificuldade nao sai', () => {
    const e = new Edges(enabledActions('PLENO', 1));
    expect(e.press('forward', 'touch')).toEqual({ edge: false, cmd: null });
    expect(e.press('hold1', 'touch').cmd).toBeNull();
  });
  it('held() lista o que soltar', () => {
    const e = new Edges(enabledActions('PLENO', 1));
    e.press('soft', 'touch');
    e.press('left', 'key:KeyA');
    expect(e.held()).toEqual([['soft', 'touch'], ['left', 'key:KeyA']]);
  });
});
