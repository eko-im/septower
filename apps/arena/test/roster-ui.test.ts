// Honestidade de `implemented.ui` no elenco: o flag so e true quando a arena ou o controle desenha o efeito.
//
// Regra (docs: reports/septower-ui-flags.md):
// - Cada efeito (passivo, supremo, deficiencia) tem 1+ "lados". Um lado e `felt` quando so muda um numero
//   continuo (massa, atrito, velocidade, espera, tempo de chegada): a pessoa sente, nao ha o que desenhar.
// - Lado nao `felt` (estado ou evento discreto: trava, flag, fila, escudo, solda, teleporte, peca forcada)
//   precisa de 1+ desenho proprio na arena ou no controle (`shows`). Vazio = nao desenhado.
// - ui = sim E existe 1+ lado visto E todo lado visto tem desenho. Efeito so `felt` fica ui:false.
// - O raio de lancamento e o flash de acerto (juice.ts) sao genericos de toda magia: nao contam como desenho
//   do efeito.
// O teste falha nos dois sentidos: ui:true sem desenho, e desenho completo com ui:false.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CharacterId, EffectBase, MatchSnapshot } from '@septower/shared/view';
import type { SelfSnapshot } from '@septower/shared/net';
import { ROSTER } from '../src/shared.js';
import { effectVisual } from '../src/look.js';
import { effectBaseView, lockReasons } from '../../controller/src/effects.js';
import { magicView, statusView } from '../../controller/src/messages.js';

type Slot = 'passive' | 'supreme' | 'deficiency';
/** EffectBase = case no switch do desenho; o resto = campo do snapshot que o controle desenha. */
type Draws = EffectBase | 'queue' | 'holds' | 'shield' | 'locked';
interface Proof { on: 'arena' | 'controller'; draws: Draws }
type Side = { what: string; felt: true } | { what: string; shows: Proof[] };

const felt = (what: string): Side => ({ what, felt: true });
const seen = (what: string, ...shows: Proof[]): Side => ({ what, shows });
const A = (draws: Draws): Proof => ({ on: 'arena', draws });
const C = (draws: Draws): Proof => ({ on: 'controller', draws });
/** Efeito na vaga: selo/tinta na arena e selo/trava no controle. */
const both = (b: EffectBase): Proof[] => [A(b), C(b)];

/** Onde cada efeito aparece. Fonte: sim.ts (o que o efeito liga) + look.ts / effects.ts / main.ts (quem desenha). */
const UI_PROOF: Readonly<Record<CharacterId, Record<Slot, Side[]>>> = {
  suleiman: {
    passive: [seen('fila de 3 pecas', C('queue')), felt('+15% massa nos 3 m de baixo')],
    supreme: [seen('dark: proxima peca do alvo vira MEGA6 (forcedNext, fora da fila)')],
    deficiency: [felt('queda 15% mais rapida')],
  },
  lauma: {
    passive: [seen('amortecimento de crise', ...both('crisis'))],
    supreme: [seen('light: solda os 3 ultimos blocos (junta, sem flag)'), seen('dark: giro travado', ...both('rotation-lock'))],
    deficiency: [seen('esquerda/direita invertidas', ...both('context-switch'))],
  },
  emilson: {
    passive: [seen('sombra da melhor posicao (sim:false)')],
    supreme: [seen('light: endireita o bloco mais torto (teleporte, sem marca)'), seen('dark: previa falsa', ...both('fake-preview'))],
    deficiency: [seen('HTTP 429: comandos travados', C('locked'))],
  },
  frederico: {
    passive: [seen('2 slots de hold', C('holds'))],
    supreme: [seen('light: proxima peca vira I (forcedNext, fora da fila)'), seen('dark: NFR 2x2x2 no alvo (forcedNext)')],
    deficiency: [seen('hard drop travado', ...both('adr-review'))],
  },
  pablo: {
    passive: [felt('+40% atrito no encaixe alinhado')],
    supreme: [seen('light: realinha 2 blocos (teleporte, sem marca)'), seen('dark: sem contraste', ...both('low-contrast'))],
    deficiency: [seen('torre tremendo', ...both('pixel-tremor'))],
  },
  fernando: {
    passive: [felt('move e gira 30% mais rapido')],
    supreme: [seen('light: atravessa a lateral', ...both('z-index')), seen('dark: empurra o topo do alvo (impulso, sem marca)')],
    deficiency: [seen('peca pula meio bloco ao levar magia (teleporte, sem marca)')],
  },
  samuel: {
    passive: [felt('+35% massa na metade de baixo')],
    supreme: [seen('light: ROLLBACK de 3 s (teleporte, sem marca)'), seen('dark: congela o alvo', C('locked'))],
    deficiency: [seen('controle em terminal JSON cinza', ...both('json-terminal'))],
  },
  nelcael: {
    passive: [felt('base mais pesada, espera menor no topo')],
    supreme: [seen('light: ponte', ...both('bridge')), seen('dark: CORS no alvo', ...both('cors'))],
    deficiency: [seen('a cada 6 pecas vem MEGA6 (fora da fila, sem marca)')],
  },
  rogerio: {
    passive: [seen('escudo contra a 1a magia dark', A('shield'), C('shield'))],
    supreme: [seen('light: linha-guia', ...both('laser')), seen('dark: modal de Status Report', ...both('status-modal'))],
    deficiency: [felt('2 pecas caem 25% mais rapido apos perder bloco')],
  },
  aurelio: {
    passive: [seen('blocos instaveis marcados em todas as torres', ...both('stress'))],
    supreme: [seen('light: Quality Gate', ...both('quality-gate')), seen('dark: gelatina no alvo', ...both('jelly'))],
    deficiency: [felt('+1,5 s de estabilidade na chegada')],
  },
};

const fixture = JSON.parse(readFileSync(new URL('../../../packages/shared/fixtures/snapshot-7.json', import.meta.url), 'utf8')) as MatchSnapshot;
const { bodies: _bodies, ...seat0 } = fixture.seats[0]!;
const self = (over: Partial<SelfSnapshot>): SelfSnapshot => ({ ...seat0, targets: [1], ...over });

/** true quando o desenho existe de fato (case no switch, ou funcao pura que a tela le devolve o campo). */
function renders(p: Proof): boolean {
  if (p.draws === 'queue') {
    const v = statusView(self({ queue: ['I', 'O', 'T'], effects: [] }));
    return v.queue.length === 3 && !v.fakePreview;
  }
  if (p.draws === 'holds') return statusView(self({ holds: ['I', null] })).holds.length === 2;
  if (p.draws === 'shield') return magicView(self({ magic: { ...seat0.magic, shield: true } }), 120).shield;
  if (p.draws === 'locked') return p.on === 'controller' && lockReasons(self({ lockedTicks: 60, effects: [] }), 120).length > 0;
  if (p.on === 'arena') {
    const v = effectVisual(p.draws) as unknown;
    if (typeof v !== 'object' || v === null) return false; // case removido: o default devolve o proprio id
    const { badge, tint, onBody } = v as ReturnType<typeof effectVisual>;
    return badge !== '' || tint !== null || onBody;
  }
  try {
    return effectBaseView(p.draws).text.length > 0;
  } catch {
    return false; // case removido: o default lanca
  }
}

const SLOTS: readonly Slot[] = ['passive', 'supreme', 'deficiency'];
const rows = ROSTER.flatMap((c) => SLOTS.map((slot) => ({ key: `${c.id}.${slot}`, ability: c[slot], sides: UI_PROOF[c.id][slot] })));

describe('implemented.ui so com desenho', () => {
  it('toda linha do elenco tem prova declarada (30 efeitos)', () => {
    expect(rows).toHaveLength(30);
    for (const r of rows) expect(r.sides.length, r.key).toBeGreaterThan(0);
  });

  it.each(rows)('$key: ui bate com a regra', ({ key, ability, sides }) => {
    const looked = sides.filter((s): s is { what: string; shows: Proof[] } => !('felt' in s));
    for (const s of looked) for (const p of s.shows) expect(renders(p), `${key}: ${p.on} desenha ${p.draws}`).toBe(true);
    const drawn = looked.length > 0 && looked.every((s) => s.shows.length > 0);
    expect(ability.implemented.ui, `${key}: ui deveria ser ${ability.implemented.sim && drawn}`).toBe(ability.implemented.sim && drawn);
  });

  it('as telas chamam os desenhos (caminho ate o pixel)', () => {
    const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
    const hud = src('../src/ui.ts');
    const inst = src('../src/instances.ts');
    const phone = src('../../controller/src/main.ts');
    expect(hud).toMatch(/effectVisual\(effectBase\(e\.id\)\)\.badge/);
    expect(hud).toMatch(/s\.magic\.shield\) badges\.push\('escudo'\)/);
    expect(inst).toMatch(/effectVisual\(effectBase\(e\.id\)\)\.tint/);
    expect(inst).toMatch(/stress\.has\(body\.id\) \? STRESS_COLOR/);
    expect(phone).toMatch(/effectView\(fx\)/);
    expect(phone).toMatch(/lockReasons\(self, PHYSICS\.tickHz\)/);
    expect(phone).toMatch(/pieces\('fila', queue\)/);
    expect(phone).toMatch(/pieces\('hold', v\.holds\)/);
    expect(phone).toMatch(/mv\.shield/);
  });
});
