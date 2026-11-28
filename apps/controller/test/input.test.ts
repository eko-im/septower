import { describe, expect, it } from 'vitest';
import { parseCommand } from '@septower/shared/protocol';
import { commandFor, diffActions, Edges, enabledActions, keyAction, padActions, type Action } from '../src/input.js';

const ALL: Action[] = ['left', 'right', 'forward', 'back', 'rotXp', 'rotXn', 'rotYp', 'rotYn', 'rotZp', 'rotZn', 'soft', 'hard', 'hold0', 'hold1'];

describe('enabledActions', () => {
  it('2.5D (PLENO) libera so x e giro em z; 1 hold', () => {
    expect([...enabledActions('PLENO', 1)].sort()).toEqual(['hard', 'hold0', 'left', 'right', 'rotZn', 'rotZp', 'soft']);
  });
  it('3D (STAFF) libera z e os 3 eixos; Frederico ganha o 2o hold', () => {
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
  it('segurar direcional 2 s (gamepad a 60 Hz + teclado + toque) gera <= 2 mensagens', () => {
    const e = new Edges(enabledActions('STAFF', 1));
    const sent: unknown[] = [];
    const out = (r: { cmd: unknown }) => { if (r.cmd) sent.push(r.cmd); };
    out(e.press('left', 'touch'));
    out(e.press('left', 'key:ArrowLeft'));
    let prev = new Set<Action>();
    for (let frame = 0; frame < 120; frame++) {
      const next = padActions([], [-1, 0]);
      const { down, up } = diffActions(prev, next);
      for (const a of up) out(e.release(a, 'pad:0'));
      for (const a of down) out(e.press(a, 'pad:0'));
      prev = next;
    }
    out(e.release('left', 'pad:0'));
    out(e.release('left', 'key:ArrowLeft'));
    out(e.release('left', 'touch'));
    expect(sent.length).toBeLessThanOrEqual(2);
    expect(sent).toEqual([{ t: 'move', dx: -1, dz: 0 }]);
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
