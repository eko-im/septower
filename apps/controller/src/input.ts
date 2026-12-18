// Mapa de entrada (toque, teclado, gamepad) -> Command. Funcoes puras, testadas em test/input.test.ts.
// Envia na borda (apertou/soltou), nunca por quadro: o servidor corta acima de 40 msg/s.
// Direcao segurada repete o move no ritmo da espera do jogo, com teto de 20 msg/s.
import type { Command } from '@septower/shared/protocol';
import type { CharacterId } from '@septower/shared/view';
import { DIFFICULTIES, PHYSICS, resolveModifiers, type DifficultyId } from './shared.js';

export type Action =
  | 'left' | 'right' | 'forward' | 'back'
  | 'rotXp' | 'rotXn' | 'rotYp' | 'rotYn' | 'rotZp' | 'rotZn'
  | 'soft' | 'hard' | 'hold0' | 'hold1';

/** Acoes que repetem enquanto seguradas (o sim anda 1 passo por move). */
export const REPEATS: ReadonlySet<Action> = new Set(['left', 'right', 'forward', 'back']);
export const MAX_REPEAT_PER_SEC = 20;

/**
 * Intervalo de repeticao: a espera do jogo (inputCooldownTicks / tickHz) vezes o inputCooldownMul e o moveCooldownMul do personagem.
 * shortcut: ignora o highCooldownMul do Otto (depende da altura da torre, que o controle nao calcula);
 * nesse caso o sim descarta o move extra. Trocar se o snapshot passar a mandar a espera atual.
 */
export function repeatIntervalMs(character: CharacterId | null): number {
  const m = resolveModifiers(character);
  const ticks = Math.max(1, Math.round(PHYSICS.inputCooldownTicks * m.inputCooldownMul * m.moveCooldownMul));
  return Math.max(1000 / MAX_REPEAT_PER_SEC, (ticks / PHYSICS.tickHz) * 1000);
}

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
 * Direcao segurada repete em `due(now)`; soltar cancela na hora.
 */
export class Edges {
  private readonly holders = new Map<Action, Set<string>>();
  /** O sim tem uma espera comum aos dois eixos. */
  private nextAt: number | null = null;
  constructor(public enabled: ReadonlySet<Action> = new Set(), public repeatMs = repeatIntervalMs(null)) {}

  /** edge = esta acao acabou de ficar apertada; cmd = o que enviar. */
  press(a: Action, src: string, now = 0): { edge: boolean; cmd: Command | null } {
    if (!this.enabled.has(a)) return { edge: false, cmd: null };
    const set = this.holders.get(a) ?? new Set<string>();
    const edge = set.size === 0;
    set.add(src);
    this.holders.set(a, set);
    // Primeira repeticao espera 2 intervalos: um toque rapido anda 1 passo so.
    if (edge && REPEATS.has(a)) this.nextAt ??= now + 2 * this.repeatMs;
    return { edge, cmd: edge ? commandFor(a, true) : null };
  }

  release(a: Action, src: string): { edge: boolean; cmd: Command | null } {
    const set = this.holders.get(a);
    if (!set?.delete(src) || set.size > 0) return { edge: false, cmd: null };
    this.holders.delete(a);
    if (REPEATS.has(a) && ![...this.holders.keys()].some((key) => REPEATS.has(key))) this.nextAt = null;
    return { edge: true, cmd: commandFor(a, false) };
  }

  /** Repeticoes vencidas ate `now`. Atraso grande (aba parada) gera 1 repeticao, nao uma rajada. */
  due(now: number): Command[] {
    if (this.nextAt === null || now < this.nextAt) return [];
    this.nextAt = Math.max(this.nextAt + this.repeatMs, now + this.repeatMs / 2);
    const axis = (positive: Action, negative: Action): -1 | 0 | 1 => {
      const p = this.holders.has(positive), n = this.holders.has(negative);
      return p === n ? 0 : p ? 1 : -1;
    };
    const dx = axis('right', 'left'), dz = axis('back', 'forward');
    return dx || dz ? [{ t: 'move', dx, dz }] : [];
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
