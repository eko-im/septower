// Mapa de entrada (toque, teclado, gamepad) -> Command. Funcoes puras, testadas em test/input.test.ts.
// Envia so na borda (apertou/soltou), nunca por quadro: o servidor corta acima de 40 msg/s.
import type { Command } from '@septower/shared/protocol';
import { DIFFICULTIES, type DifficultyId } from './shared.js';

export type Action =
  | 'left' | 'right' | 'forward' | 'back'
  | 'rotXp' | 'rotXn' | 'rotYp' | 'rotYn' | 'rotZp' | 'rotZn'
  | 'soft' | 'hard' | 'hold0' | 'hold1';

/** Acoes que a dificuldade e o numero de holds liberam. */
export function enabledActions(difficulty: DifficultyId, holdSlots: number): Set<Action> {
  const d = DIFFICULTIES[difficulty];
  const out = new Set<Action>(['left', 'right', 'soft', 'hard']);
  if (!d.lockZ) { out.add('forward'); out.add('back'); }
  for (const axis of d.rotationAxes) {
    const a = axis.toUpperCase() as 'X' | 'Y' | 'Z';
    out.add(`rot${a}p`);
    out.add(`rot${a}n`);
  }
  if (holdSlots >= 1) out.add('hold0');
  if (holdSlots >= 2) out.add('hold1');
  return out;
}

/** Comando a enviar ao apertar (down=true) ou soltar. null = nada a enviar. */
export function commandFor(action: Action, down: boolean): Command | null {
  if (action === 'soft') return { t: 'soft', on: down };
  if (!down) return null;
  switch (action) {
    case 'left': return { t: 'move', dx: -1, dz: 0 };
    case 'right': return { t: 'move', dx: 1, dz: 0 };
    case 'forward': return { t: 'move', dx: 0, dz: -1 };
    case 'back': return { t: 'move', dx: 0, dz: 1 };
    case 'rotXp': return { t: 'rotate', axis: 'x', dir: 1 };
    case 'rotXn': return { t: 'rotate', axis: 'x', dir: -1 };
    case 'rotYp': return { t: 'rotate', axis: 'y', dir: 1 };
    case 'rotYn': return { t: 'rotate', axis: 'y', dir: -1 };
    case 'rotZp': return { t: 'rotate', axis: 'z', dir: 1 };
    case 'rotZn': return { t: 'rotate', axis: 'z', dir: -1 };
    case 'hard': return { t: 'hard' };
    case 'hold0': return { t: 'hold', slot: 0 };
    case 'hold1': return { t: 'hold', slot: 1 };
  }
}

/** Teclado (KeyboardEvent.code). */
export const KEYMAP: Readonly<Record<string, Action>> = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  KeyW: 'forward', KeyS: 'back',
  ArrowUp: 'rotZp', KeyX: 'rotZp', KeyZ: 'rotZn',
  KeyE: 'rotYp', KeyQ: 'rotYn',
  KeyR: 'rotXp', KeyF: 'rotXn',
  ArrowDown: 'soft', ShiftLeft: 'soft', ShiftRight: 'soft',
  Space: 'hard',
  KeyC: 'hold0', KeyV: 'hold1',
};

export const keyAction = (code: string): Action | null => KEYMAP[code] ?? null;

/** Gamepad no layout "standard" (indice do botao -> acao). */
export const PAD_BUTTONS: Readonly<Record<number, Action>> = {
  0: 'hard', 1: 'rotZp', 2: 'rotZn', 3: 'hold0',
  4: 'rotYn', 5: 'rotYp', 6: 'hold1', 7: 'soft',
  10: 'rotXn', 11: 'rotXp',
  12: 'forward', 13: 'back', 14: 'left', 15: 'right',
};
export const STICK_DEADZONE = 0.5;

/** Acoes apertadas agora num gamepad (botoes + analogico esquerdo). */
export function padActions(buttons: readonly boolean[], axes: readonly number[]): Set<Action> {
  const out = new Set<Action>();
  buttons.forEach((on, i) => { const a = PAD_BUTTONS[i]; if (on && a) out.add(a); });
  const [x = 0, y = 0] = axes;
  if (x <= -STICK_DEADZONE) out.add('left');
  if (x >= STICK_DEADZONE) out.add('right');
  if (y <= -STICK_DEADZONE) out.add('forward');
  if (y >= STICK_DEADZONE) out.add('back');
  return out;
}

/**
 * Borda de cada acao, juntando toque, teclado e gamepad: so o primeiro aperto e o ultimo soltar contam.
 * Segurar nao gera mensagem nova; a repeticao, se houver, e do sim.
 */
export class Edges {
  private readonly holders = new Map<Action, Set<string>>();
  constructor(public enabled: ReadonlySet<Action> = new Set()) {}

  /** edge = esta acao acabou de ficar apertada; cmd = o que enviar. */
  press(a: Action, src: string): { edge: boolean; cmd: Command | null } {
    if (!this.enabled.has(a)) return { edge: false, cmd: null };
    const set = this.holders.get(a) ?? new Set<string>();
    const edge = set.size === 0;
    set.add(src);
    this.holders.set(a, set);
    return { edge, cmd: edge ? commandFor(a, true) : null };
  }

  release(a: Action, src: string): { edge: boolean; cmd: Command | null } {
    const set = this.holders.get(a);
    if (!set?.delete(src) || set.size > 0) return { edge: false, cmd: null };
    return { edge: true, cmd: commandFor(a, false) };
  }

  /** Tudo que esta apertado agora (para soltar ao sair da tela ou perder a rede). */
  held(): [Action, string][] {
    return [...this.holders].flatMap(([a, set]) => [...set].map((src): [Action, string] => [a, src]));
  }
}

/** O que mudou entre dois quadros: o que apertou e o que soltou. */
export function diffActions(prev: ReadonlySet<Action>, next: ReadonlySet<Action>): { down: Action[]; up: Action[] } {
  return { down: [...next].filter((a) => !prev.has(a)), up: [...prev].filter((a) => !next.has(a)) };
}
