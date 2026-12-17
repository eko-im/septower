// Honestidade de `implemented.ui` no elenco: o flag so e true quando a arena ou o controle desenha o efeito.
//
// Regra (docs: reports/septower-ui-flags.md, reports/septower-ui-effects-rest.md):
// - Cada efeito (passivo, supremo, deficiencia) tem 1+ "lados". Lado `felt` muda so um numero continuo (massa,
//   atrito, velocidade, espera, tempo de chegada); lado visto e estado ou evento discreto (trava, flag, fila,
//   escudo, solda, teleporte, peca forcada).
// - Todo lado precisa de 1+ desenho proprio na arena ou no controle (`shows`). Lado felt desenha a regra com os
//   numeros do elenco (etiqueta no controle, contagem na arena); lado visto desenha o estado ou o evento real.
// - ui = sim E todo lado tem desenho. Lado sem desenho = ui:false.
// - O raio de lancamento e o flash de acerto (juice.ts) sao genericos de toda magia: nao contam como desenho
//   do efeito.
// O teste falha nos dois sentidos: ui:true sem desenho, e desenho completo com ui:false.
import { readFileSync } from 'node:fs';
import { InstancedMesh, NullEngine, Scene, StandardMaterial } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { BodySnapshot, CharacterId, EffectBase, GameEvent, MatchSnapshot, PieceKind, SeatSnapshot } from '@septower/shared/view';
import type { SelfSnapshot } from '@septower/shared/net';
import { ROSTER, resolveModifiers } from '../src/shared.js';
import { effectVisual } from '../src/look.js';
import { CueTracker, finishHoldFor, SPELL_CUE } from '../src/cues.js';
import { bodyColor, KIND_COLOR } from '../src/instances.js';
import { PlacementGhost } from '../src/placement.js';
import { copilotoSample } from '../src/demo.js';
import { effectBaseView, lockReasons, traitChips, type TraitId } from '../../controller/src/effects.js';
import { magicView, statusView } from '../../controller/src/messages.js';

type Slot = 'passive' | 'supreme' | 'deficiency';
/** Desenhos da arena que nao vem de flag: ver src/cues.ts. */
type Cue = 'weld' | 'teleport' | 'layout-shift' | 'coupled' | 'penalty' | 'finish-extra' | 'cable-tie' | 'maint-alert' | 'firm-hand' | 'slow-hard';
const CUES: readonly Cue[] = ['weld', 'teleport', 'layout-shift', 'coupled', 'penalty', 'finish-extra', 'cable-tie', 'maint-alert', 'firm-hand', 'slow-hard'];
/** EffectBase = case no switch do desenho; o resto = campo do snapshot ou regra do elenco que a tela desenha. */
type Draws = EffectBase | 'queue' | 'holds' | 'shield' | 'locked' | 'placement-hint' | Cue | `trait:${TraitId}` | `spell:${'light' | 'dark'}`;
interface Proof { on: 'arena' | 'controller'; draws: Draws }
type Side = { what: string; felt?: true; shows: Proof[] };

const felt = (what: string, ...shows: Proof[]): Side => ({ what, felt: true, shows });
const seen = (what: string, ...shows: Proof[]): Side => ({ what, shows });
const A = (draws: Draws): Proof => ({ on: 'arena', draws });
const C = (draws: Draws): Proof => ({ on: 'controller', draws });
/** Efeito na vaga: selo/tinta na arena e selo/trava no controle. */
const both = (b: EffectBase): Proof[] => [A(b), C(b)];

/** Onde cada efeito aparece. Fonte: sim.ts (o que o efeito liga) + look.ts / cues.ts / effects.ts / main.ts (quem desenha). */
const UI_PROOF: Readonly<Record<CharacterId, Record<Slot, Side[]>>> = {
  dorval: {
    passive: [seen('fila de 3 pecas', C('queue')), felt('+15% massa nos 3 m de baixo', C('trait:lowMassMul'))],
    supreme: [seen('dark: proxima peca do alvo vira MEGA6 (forcedNext)', A('spell:dark'))],
    deficiency: [felt('queda 15% mais rapida', C('trait:fallSpeedMul'))],
  },
  brisa: {
    passive: [seen('amortecimento de crise', ...both('crisis'))],
    supreme: [seen('light: solda os 3 ultimos blocos', A('spell:light'), A('weld')), seen('dark: giro travado', ...both('rotation-lock'))],
    deficiency: [seen('esquerda/direita invertidas', ...both('context-switch'))],
  },
  tavio: {
    passive: [seen('sombra do encaixe recomendado ao receber a peca', A('placement-hint'))],
    supreme: [seen('light: endireita o bloco mais torto (teleporte)', A('spell:light'), A('teleport')), seen('dark: previa falsa', ...both('fake-preview'))],
    deficiency: [seen('HTTP 429: comandos travados', C('locked'))],
  },
  hugo: {
    passive: [seen('2 slots de hold', C('holds'))],
    supreme: [seen('light: proxima peca vira I (forcedNext)', A('spell:light')), seen('dark: NFR 2x2x2 no alvo (forcedNext)', A('spell:dark'))],
    deficiency: [seen('hard drop travado', ...both('adr-review'))],
  },
  ivo: {
    passive: [felt('+40% atrito no encaixe alinhado', C('trait:gridSnap'))],
    supreme: [seen('light: realinha 2 blocos (teleporte)', A('spell:light'), A('teleport')), seen('dark: sem contraste', ...both('low-contrast'))],
    deficiency: [seen('torre tremendo', ...both('pixel-tremor'))],
  },
  zeno: {
    passive: [felt('move e gira 30% mais rapido', C('trait:inputCooldownMul'))],
    supreme: [seen('light: atravessa a lateral', ...both('z-index')), seen('dark: empurra o topo do alvo (impulso)', A('spell:dark'))],
    deficiency: [seen('peca pula meio bloco ao levar magia (teleporte)', A('layout-shift'), A('teleport'))],
  },
  bento: {
    passive: [felt('+35% massa na metade de baixo', C('trait:lowMassMul'))],
    supreme: [seen('light: ROLLBACK de 3 s (teleporte)', A('spell:light'), A('teleport')), seen('dark: congela o alvo', C('locked'), A('spell:dark'))],
    deficiency: [seen('controle em terminal JSON cinza', ...both('json-terminal'))],
  },
  otto: {
    passive: [felt('base mais pesada', C('trait:lowMassMul')), felt('espera menor no topo', C('trait:highCooldownMul'))],
    supreme: [seen('light: ponte', ...both('bridge')), seen('dark: CORS no alvo', ...both('cors'))],
    deficiency: [seen('a cada 6 pecas vem MEGA6 (fora da fila)', A('coupled'))],
  },
  dimas: {
    passive: [seen('escudo contra a 1a magia dark', A('shield'), C('shield'))],
    supreme: [seen('light: linha-guia', ...both('laser')), seen('dark: modal de Status Report', ...both('status-modal'))],
    deficiency: [felt('2 pecas caem 25% mais rapido apos perder bloco', A('penalty'), C('trait:lostBlockPenalty'))],
  },
  ciro: {
    passive: [seen('blocos instaveis marcados em todas as torres', ...both('stress'))],
    supreme: [seen('light: Quality Gate', ...both('quality-gate')), seen('dark: gelatina no alvo', ...both('jelly'))],
    deficiency: [felt('+0,25 s de estabilidade na chegada', A('finish-extra'), C('trait:finishHoldExtra'))],
  },
  jonas: {
    passive: [felt('a cada 4 pousos, bloco amortecido 1,5 s', A('cable-tie'), C('trait:cableTie'))],
    supreme: [felt('light: organizacao amortece a torre 3 s', A('spell:light')), seen('dark: peca do alvo puxada pro meio (teleporte)', A('spell:dark'), A('teleport'))],
    deficiency: [seen('a cada 10 pousos, comandos travados 0,8 s', A('maint-alert'), C('locked'))],
  },
  yara: {
    passive: [felt('+25% de atrito no pouso', A('firm-hand'), C('trait:landFrictionMul'))],
    supreme: [seen('light: +1 escudo', A('spell:light'), A('shield'), C('shield')), seen('dark: proxima peca do alvo vira S (forcedNext)', A('spell:dark'))],
    deficiency: [felt('hard drop 30% mais lento', A('slow-hard'), C('trait:hardDropMul'))],
  },
  nilo: {
    passive: [seen('fila de 2 pecas', C('queue'))],
    supreme: [seen('light: proxima peca vira O (forcedNext)', A('spell:light')), seen('dark: peca do alvo sobe 3 m (teleporte)', A('spell:dark'), A('teleport'))],
    deficiency: [felt('espera 15% maior entre movimentos', C('trait:inputCooldownMul'))],
  },
  lia: {
    passive: [felt('carga +25% por pouso', C('trait:chargeMul'))],
    supreme: [seen('light: troca a peca da vez pela 1a da fila', A('spell:light')), seen('dark: peca do alvo gira 90 graus', A('spell:dark'))],
    deficiency: [felt('soft drop 25% mais lento', C('trait:softDropMul'))],
  },
  rita: {
    passive: [felt('girar espera 40% menos', C('trait:rotateCooldownMul'))],
    supreme: [seen('light: peca vai para o melhor encaixe (teleporte)', A('spell:light'), A('teleport')), seen('dark: peca do alvo vai para o hold dele', A('spell:dark'), C('holds'))],
    deficiency: [felt('peca nasce 1 m mais perto da torre', C('trait:spawnLowerMeters'))],
  },
  ari: {
    passive: [seen('peca nasce girada para o encaixe', C('trait:autoOrient'))],
    supreme: [seen('light: 2 pecas vao ao encaixe e caem (teleporte)', A('spell:light'), A('teleport')), seen('dark: esquerda e direita trocadas no alvo', A('spell:dark'), ...both('context-switch'))],
    deficiency: [seen('sem hold', C('trait:noHold'))],
  },
  vera: {
    passive: [seen('comeca com O no hold', C('holds'), C('trait:startHold'))],
    supreme: [seen('light: arquiva as magias dark da propria vaga', A('spell:light')), seen('dark: hard drop do alvo travado 2 s', A('spell:dark'), ...both('adr-review'))],
    deficiency: [seen('nao ve a fila', C('trait:noPreview'))],
  },
  felix: {
    passive: [felt('bloco perdido soma 50% de um pouso a carga', C('trait:lostChargeRefund'))],
    supreme: [felt('light: blocos pousados pesam o dobro', A('spell:light')), seen('dark: alvo perde a carga da magia', A('spell:dark'))],
    deficiency: [seen('peca nova com comandos travados 0,2 s', C('locked'), C('trait:spawnLock'))],
  },
  gilda: {
    passive: [seen('a cada 12 pousos, 1 escudo (no maximo 1)', A('shield'), C('shield'), C('trait:shieldEvery'))],
    supreme: [seen('light: todo bloco pousado para na hora', A('spell:light')), seen('dark: bloco mais alto do alvo sai, sem custar vida', A('spell:dark'))],
    deficiency: [felt('mover espera 25% mais', C('trait:moveCooldownMul'))],
  },
  pedro: {
    passive: [felt('soft drop 50% mais rapido', C('trait:softDropMul'))],
    supreme: [felt('light: a peca da vez e as 2 seguintes caem 40% mais devagar', A('spell:light')), felt('dark: peca do alvo cai 50% mais rapido por 4 s', A('spell:dark'))],
    deficiency: [felt('cada pouso conta 20% menos para a carga', C('trait:chargeMul'))],
  },
  olga: {
    passive: [felt('magia dark com prazo dura 50% menos', C('trait:darkDurationMul'))],
    supreme: [seen('light: a proxima magia dark recebida volta para quem lancou', A('spell:light')), felt('dark: mover e girar do alvo esperam o dobro por 4 s', A('spell:dark'))],
    deficiency: [felt('recarga da magia 50% mais longa', C('trait:magicCooldownMul'))],
  },
  mara: {
    passive: [felt('o vento empurra a torre dela 60% menos', C('trait:windMul'))],
    supreme: [seen('light: a proxima peca e a padrao que melhor encaixa na torre (forcedNext)', A('spell:light')), felt('dark: rajada de vento na torre do alvo por 3 s', A('spell:dark'))],
    deficiency: [seen('cada peca nasce girada 1/4 de volta a mais que a anterior', C('trait:spawnSpin'))],
  },
  raul: {
    passive: [felt('magia dark que acerta o rival adianta 1 pouso da carga', C('trait:hitCommission'))],
    supreme: [seen('light: a peca da vez perde 1 cubo (forma nova)', A('spell:light')), seen('dark: a peca do alvo ganha 1 cubo (forma nova)', A('spell:dark'))],
    deficiency: [felt('peca nasce 1 m fora do centro, um lado de cada vez', C('trait:spawnOffset'))],
  },
  caio: {
    passive: [felt('mover espera 35% menos', C('trait:moveCooldownMul'))],
    supreme: [seen('light: a peca da vez desce ate 1 m acima da torre (teleporte)', A('spell:light'), A('teleport')), seen('dark: solavanco para cima na torre do alvo (impulso)', A('spell:dark'))],
    deficiency: [felt('girar espera 30% mais', C('trait:rotateCooldownMul'))],
  },
};

const fixture = JSON.parse(readFileSync(new URL('../../../packages/shared/fixtures/snapshot-7.json', import.meta.url), 'utf8')) as MatchSnapshot;
const { bodies: _bodies, ...seat0 } = fixture.seats[0]!;
const self = (over: Partial<SelfSnapshot>): SelfSnapshot => ({ ...seat0, targets: [1], ...over });

// Cenas pequenas para o CueTracker: 2 vagas (0 = quem age, 1 = rival).
const body = (id: number, kind: PieceKind = 'O', snap = false): BodySnapshot =>
  ({ id, kind, pos: { x: 0, y: id, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 }, ...(snap ? { snap: true as const } : {}) });
const seatOf = (index: number, character: CharacterId | null, bodies: BodySnapshot[]): SeatSnapshot =>
  ({ ...seat0, index, character, effects: [], bodies });
const snapOf = (tick: number, seats: SeatSnapshot[], events: GameEvent[] = []): MatchSnapshot => ({ tick, winner: null, seats, events });
const RIVAL = (ids: number[] = [90]) => seatOf(1, 'ciro', ids.map((i) => body(i)));

const places = [{ x: 0, z: 0, yaw: 0 }, { x: 10, z: -8, yaw: Math.PI / 2 }];
const hint = { x: 0.5, y: 2.5, z: -0.5, cells: [[0, 0, -1], [0, 0, 0], [0, 0, 1], [0, 1, 1]] as const };
const hintedSeat = (who: CharacterId) => ({ ...seatOf(1, who, [body(8, 'L')]), placementHint: hint });
function withGhost<T>(test: (ghost: PlacementGhost, scene: Scene) => T): T {
  const engine = new NullEngine(), scene = new Scene(engine);
  try { return test(new PlacementGhost(scene), scene); }
  finally { scene.dispose(); engine.dispose(); }
}

/** Roda a cena e devolve o tracker no fim (relogio fixo: nada expira). */
function run(...snaps: MatchSnapshot[]): CueTracker {
  const t = new CueTracker();
  snaps.forEach((s, i) => t.push(s, i * 33));
  return t;
}
const has = (texts: string[], part: string) => texts.some((x) => x.includes(part));

/** Desenho de cada efeito da arena sem flag, rodando o CueTracker numa cena com o evento real do sim. */
function rendersCue(cue: Cue, who: CharacterId): boolean {
  switch (cue) {
    case 'weld': {
      const t = run(
        snapOf(1, [seatOf(0, who, [1, 2, 3, 4, 5].map((i) => body(i))), RIVAL()]),
        snapOf(2, [seatOf(0, who, [1, 2, 3, 4, 5].map((i) => body(i))), RIVAL()], [{ tick: 2, type: 'cast', from: 0, side: 'light', character: who }]),
      );
      const out: [number, number, number] = [0, 0, 0];
      const plain = [...KIND_COLOR.O];
      const c = bodyColor(3, 'O', null, new Set(), t.welded, 0, out);
      return [2, 3, 4].every((i) => t.welded.has(i)) && !t.welded.has(5) && !t.welded.has(1) && c.some((x, i) => Math.abs(x - plain[i]!) > 0.1);
    }
    case 'teleport': {
      const t = run(snapOf(1, [seatOf(0, who, [body(1), body(2, 'T', true)]), RIVAL()]));
      const out: [number, number, number] = [0, 0, 0];
      const lit = [...bodyColor(2, 'T', null, new Set(), undefined, t.flash(2, 33), out)];
      const plain = [...KIND_COLOR.T];
      return t.flash(2, 33) > 0 && t.flash(1, 33) === 0 && lit.some((x, i) => x - plain[i]! > 0.5);
    }
    case 'layout-shift': {
      const t = run(
        snapOf(1, [seatOf(0, who, [body(1), body(2)]), RIVAL()]),
        snapOf(2, [seatOf(0, who, [body(1), body(2, 'O', true)]), RIVAL()], [{ tick: 2, type: 'hit', from: 1, to: 0, side: 'dark', character: 'brisa' }]),
      );
      return has(t.texts(0, 66), 'Layout Shift');
    }
    case 'coupled': {
      const t = run(snapOf(1, [seatOf(0, who, [body(1)]), RIVAL()]), snapOf(2, [seatOf(0, who, [body(1), body(2, 'MEGA6')]), RIVAL()]));
      const other = run(snapOf(1, [seatOf(0, 'brisa', [body(1)]), RIVAL()]), snapOf(2, [seatOf(0, 'brisa', [body(1), body(2, 'MEGA6')]), RIVAL()]));
      return has(t.texts(0, 66), 'Acoplada') && !has(other.texts(0, 66), 'Acoplada');
    }
    case 'penalty': {
      const ids = (n: number) => Array.from({ length: n }, (_, i) => body(i + 1));
      const snaps = [
        snapOf(1, [seatOf(0, who, ids(2)), RIVAL()]),
        snapOf(2, [seatOf(0, who, ids(2)), RIVAL()], [{ tick: 2, type: 'lost', from: 0 }]),
        snapOf(3, [seatOf(0, who, ids(3)), RIVAL()]),
        snapOf(4, [seatOf(0, who, ids(4)), RIVAL()]),
        snapOf(5, [seatOf(0, who, ids(5)), RIVAL()]),
      ];
      const t = new CueTracker();
      const seen: boolean[] = [];
      snaps.forEach((s, i) => { t.push(s, i); seen.push(has(t.texts(0, i), 'Caminho crítico')); });
      const n = resolveModifiers(who).lostBlockPenaltyPieces;
      // Peca ativa na hora da perda nao muda; as n seguintes sim; a depois delas nao.
      return n === 2 && seen.join() === 'false,false,true,true,false';
    }
    case 'finish-extra': return finishHoldFor(who, 3) > finishHoldFor(null, 3);
    case 'cable-tie': case 'maint-alert': case 'firm-hand': {
      // Texto depois do pouso numero n (eventos `land`), e so para quem tem o efeito.
      const part = { 'cable-tie': 'Abraçadeira', 'maint-alert': 'Manutenção', 'firm-hand': 'Cálculo estrutural' }[cue];
      const m = resolveModifiers(who);
      const every = cue === 'cable-tie' ? m.cableTie?.every : cue === 'maint-alert' ? m.maintAlert?.every : 1;
      if (!every) return false;
      // Relogio parado em 0: o texto dito em qualquer pouso fica. Tracker novo por contagem: so o pouso n diz.
      const fresh = (c: CharacterId, n: number) => {
        const t = new CueTracker();
        for (let i = 1; i <= n; i++) t.push(snapOf(i, [seatOf(0, c, [body(i)]), RIVAL()], [{ tick: i, type: 'land', from: 0 }]), 0);
        return has(t.texts(0, 0), part);
      };
      return fresh(who, every) && (every === 1 || !fresh(who, every - 1)) && !fresh('brisa', every);
    }
    case 'slow-hard': {
      // Peca ativa caindo 30 m/s (hard drop) entre 2 snapshots: texto; 3 m/s (queda normal): nada.
      const fall = (c: CharacterId, dy: number) => {
        const at = (y: number): BodySnapshot => ({ ...body(7), pos: { x: 0, y, z: 0 } });
        const t = run(snapOf(4, [seatOf(0, c, [body(1), at(20)]), RIVAL()]), snapOf(8, [seatOf(0, c, [body(1), at(20 - dy)]), RIVAL()]));
        return has(t.texts(0, 33), 'Acabamento impecável');
      };
      return fall(who, 1) && !fall(who, 0.1) && !fall('brisa', 1);
    }
    default: {
      const never: never = cue;
      return never;
    }
  }
}

/** true quando o desenho existe de fato (case no switch, funcao pura que a tela le, ou cena no CueTracker). */
function renders(p: Proof, who: CharacterId): boolean {
  if (p.draws === 'placement-hint') return p.on === 'arena' && withGhost((ghost, scene) => {
    ghost.update(snapOf(1, [hintedSeat(who)]), places);
    // Centros de mundo das malhas reais: L girado em profundidade no pedestal 1, nao a forma/pose do corpo.
    const want = [[8.5, 2.5, -8.5], [9.5, 2.5, -8.5], [10.5, 2.5, -8.5], [10.5, 3.5, -8.5]];
    const meshes = scene.meshes.filter((m) => m.isEnabled() && m.isVisible);
    return meshes.length === want.length && meshes.every((m, i) => {
      const pos = m.computeWorldMatrix(true).getTranslation().asArray();
      return m.getTotalVertices() > 0 && want[i]!.every((v, j) => Math.abs(v - pos[j]!) < 1e-5);
    });
  });
  if (p.draws === 'queue') {
    const v = statusView(self({ queue: ['I', 'O', 'T'], effects: [] }));
    return v.queue.length === 3 && !v.fakePreview;
  }
  if (p.draws === 'holds') return statusView(self({ holds: ['I', null] })).holds.length === 2;
  if (p.draws === 'shield') return magicView(self({ magic: { ...seat0.magic, shield: true } }), 120).shield;
  if (p.draws === 'locked') return p.on === 'controller' && lockReasons(self({ lockedTicks: 60, effects: [] }), 120).length > 0;
  if (p.draws.startsWith('trait:')) {
    const id = p.draws.slice(6) as TraitId;
    return p.on === 'controller' && traitChips(resolveModifiers(who)).some((t) => t.id === id && t.text.length > 0);
  }
  if (p.draws === 'spell:light' || p.draws === 'spell:dark') {
    const side = p.draws === 'spell:light' ? 'light' : 'dark';
    const text = SPELL_CUE[who][side];
    if (!text) return false;
    const ev: GameEvent = side === 'light'
      ? { tick: 2, type: 'cast', from: 0, side, character: who }
      : { tick: 2, type: 'hit', from: 0, to: 1, side, character: who };
    const t = run(snapOf(2, [seatOf(0, who, [body(1)]), RIVAL()], [ev]));
    return has(t.texts(side === 'light' ? 0 : 1, 33), text);
  }
  if ((CUES as readonly string[]).includes(p.draws)) return p.on === 'arena' && rendersCue(p.draws as Cue, who);
  if (p.on === 'arena') {
    const v = effectVisual(p.draws as EffectBase) as unknown;
    if (typeof v !== 'object' || v === null) return false; // case removido: o default devolve o proprio id
    const { badge, tint, onBody } = v as ReturnType<typeof effectVisual>;
    return badge !== '' || tint !== null || onBody;
  }
  try {
    return effectBaseView(p.draws as EffectBase).text.length > 0;
  } catch {
    return false; // case removido: o default lanca
  }
}

const SLOTS: readonly Slot[] = ['passive', 'supreme', 'deficiency'];
const rows = ROSTER.flatMap((c) => SLOTS.map((slot) => ({ key: `${c.id}.${slot}`, who: c.id, ability: c[slot], sides: UI_PROOF[c.id][slot] })));

describe('implemented.ui so com desenho', () => {
  it('toda linha do elenco tem prova declarada (3 efeitos por personagem, todos com sim e ui)', () => {
    expect(rows).toHaveLength(ROSTER.length * 3);
    expect(Object.keys(UI_PROOF).sort()).toEqual(ROSTER.map((c) => c.id).sort());
    expect(rows.filter((r) => r.ability.implemented.sim && r.ability.implemented.ui)).toHaveLength(ROSTER.length * 3);
    for (const r of rows) expect(r.sides.length, r.key).toBeGreaterThan(0);
  });

  it.each(rows)('$key: ui bate com a regra', ({ key, who, ability, sides }) => {
    for (const s of sides) for (const p of s.shows) expect(renders(p, who), `${key}: ${p.on} desenha ${p.draws}`).toBe(true);
    const drawn = sides.length > 0 && sides.every((s) => s.shows.length > 0);
    expect(ability.implemented.ui, `${key}: ui deveria ser ${ability.implemented.sim && drawn}`).toBe(ability.implemented.sim && drawn);
  });

  it('a fixture visual A/B so difere pelo campo placementHint', () => {
    const sample = copilotoSample(true);
    const { placementHint, ...seat } = sample.seats[0]!;
    expect(placementHint?.cells).toHaveLength(4);
    expect({ ...sample, seats: [seat] }).toEqual(copilotoSample(false));
  });

  it('Copiloto: troca a orientacao e a origem, reaproveita os recursos e desliga malhas obsoletas', () => withGhost((ghost, scene) => {
    const seat = hintedSeat('tavio'), snap = snapOf(1, [seat]);
    const visible = () => scene.meshes.filter((m) => m.isEnabled() && m.isVisible);
    ghost.update(snap, places);
    const cells = visible(), material = cells[0]!.material;
    expect(cells).toHaveLength(4);
    expect(material instanceof StandardMaterial && material.needAlphaBlending()).toBe(true);
    for (const cell of cells.slice(1)) {
      expect(cell instanceof InstancedMesh && cell.sourceMesh).toBe(cells[0]);
      expect(cell.material).toBe(material);
    }
    const textures = scene.textures.length;
    ghost.update(structuredClone(snap), places); // Igual por valor, como em outro pacote JSON.
    expect(scene.meshes).toHaveLength(4);
    visible().forEach((m, i) => expect(m).toBe(cells[i]));
    expect(scene.textures).toHaveLength(textures);
    const turned = { x: -1, y: 6, z: 2, cells: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1]] as const };
    ghost.update(snapOf(2, [{ ...seat, placementHint: turned }]), places);
    expect(visible()[3]!.computeWorldMatrix(true).getTranslation().asArray()).toEqual([13, 7, -8]);
    ghost.update(snapOf(3, [{ ...seat, placementHint: { ...hint, cells: [...hint.cells, ...turned.cells] } }]), places);
    expect(visible()).toHaveLength(8);
    ghost.update(snap, places);
    expect(visible()).toHaveLength(4);
    expect(scene.meshes).toHaveLength(8); // As quatro extras continuam no pool, mas nao na tela.
    // Nem uma dica antiga no pacote pode vazar para outra personagem, eliminada, chegada ou resultado.
    for (const off of [null, snapOf(3, []), snapOf(3, [seatOf(1, 'tavio', [])]), snapOf(3, [hintedSeat('brisa')]),
      snapOf(3, [{ ...seat, eliminated: true }]), snapOf(3, [{ ...seat, finished: true }]), { ...snap, winner: 0 }]) {
      ghost.update(snap, places);
      expect(visible()).toHaveLength(4);
      ghost.update(off, places);
      expect(visible()).toHaveLength(0);
    }
  }));

  it('as telas chamam os desenhos (caminho ate o pixel)', () => {
    const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
    const hud = src('../src/ui.ts');
    const inst = src('../src/instances.ts');
    const phone = src('../../controller/src/main.ts');
    expect(hud).toMatch(/effectVisual\(effectBase\(e\.id\)\)\.badge/);
    expect(hud).toMatch(/s\.magic\.shield\) badges\.push\('escudo'\)/);
    expect(inst).toMatch(/effectVisual\(effectBase\(e\.id\)\)\.tint/);
    expect(inst).toMatch(/if \(stress\.has\(id\)\) return STRESS_COLOR/);
    expect(phone).toMatch(/effectView\(fx\)/);
    expect(phone).toMatch(/lockReasons\(self, PHYSICS\.tickHz\)/);
    expect(phone).toMatch(/pieces\('fila', queue\)/);
    expect(phone).toMatch(/pieces\('hold', v\.holds\)/);
    expect(phone).toMatch(/mv\.shield/);
    const scene = src('../src/scene.ts');
    expect(scene).toMatch(/this\.cues\.push\(snap, nowMs\)/);
    expect(scene).toMatch(/this\.placement\.update\(this\.showPlacement \? this\.buffer\.next : null, this\.places\)/);
    expect(src('../src/main.ts')).toMatch(/arena\.setPlacementVisible\(phase === 'playing' && results === null\)/);
    expect(scene).toMatch(/welded: this\.cues\.welded, flash: this\.flashAt/);
    expect(scene).toMatch(/this\.cues\.flashing\(now\)/);
    expect(inst).toMatch(/const col = bodyColor\(body\.id/);
    expect(hud).toMatch(/cues\?\.texts\(i, now\)/);
    expect(hud).toMatch(/finishHoldFor\(s\.character, holdSeconds, rules, n\)/);
    expect(hud).toMatch(/cueTexts\.map\(\(t\) => el\('span', 'badge cue', t\)\)/);
    expect(phone).toMatch(/traitChips\(resolveModifiers\(self\.character\)\)/);
    expect(phone).toMatch(/chip\.dataset\.trait = t\.id/);
    expect(src('../src/main.ts')).toMatch(/mode\.finishHoldSeconds, arena\.cues\)/);
  });
});
