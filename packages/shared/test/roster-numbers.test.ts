// Os numeros dos textos das habilidades batem com modifiers/SUPREME (finding #2, issue #33).
// Cada numero do texto precisa de uma fonte no codigo. Ajustar um valor sem ajustar o texto
// (ou o contrario) deixa este teste vermelho.
import { describe, expect, it } from 'vitest';
import { PIECE_CELLS, ROSTER, SUPREME, resolveModifiers, type CharacterId } from '../src/index.js';

type Slot = 'passive' | 'supreme' | 'deficiency';
/** Fonte de um numero do texto: o valor que o codigo usa. */
type Source = number;

const m = resolveModifiers;
/** "+15%" <-> 1.15 ; "30% mais rapido/lento" <-> 0.7. */
const up = (mul: number) => (mul - 1) * 100;
const down = (mul: number) => (1 - mul) * 100;
const span = (cells: readonly (readonly number[])[], axis: number) =>
  Math.max(...cells.map((c) => c[axis]!)) - Math.min(...cells.map((c) => c[axis]!)) + 1;

/** Numeros de cada texto, na ordem em que aparecem. */
const SOURCES: Record<CharacterId, Record<Slot, Source[]>> = {
  dorval: {
    // "Ve 3 pecas na fila; blocos nos primeiros 3 m pesam +15%."
    passive: [m('dorval').previewCount, m('dorval').lowMassBelowY, up(m('dorval').lowMassMul)],
    // "... vira um MEGA6, o monólito.": o 6 do nome sao os cubos da peca.
    supreme: [PIECE_CELLS.MEGA6.length],
    // "Pecas descem 15% mais rapido."
    deficiency: [up(m('dorval').fallSpeedMul)],
  },
  brisa: {
    // "Torre inclinada > 12 graus ganha amortecimento por 2 s."
    passive: [m('brisa').tiltGuard!.maxTiltDeg, m('brisa').tiltGuard!.seconds],
    // Luz: soldas; sombra: um alvo escolhido.
    supreme: [SUPREME.brisa.weldCount, 1],
    // "Duas magias em < 8 s invertem esquerda/direita por 2 s."
    deficiency: [m('brisa').contextSwitch!.windowSeconds, m('brisa').contextSwitch!.seconds],
  },
  tavio: {
    passive: [],
    // "Corrige 1 bloco torto ...": sim.ts endireita so o bloco mais torto (fixo no codigo).
    supreme: [1],
    // "Mais de 7 giros na mesma peca travam os comandos por 1,2 s."
    deficiency: [m('tavio').rotationRateLimit, m('tavio').rateLimitLockSeconds],
  },
  hugo: {
    // "2 slots de Hold."
    passive: [m('hugo').holdSlots],
    // "... joga um NFR 2x2x2 no alvo."
    supreme: [span(PIECE_CELLS.NFR8, 0), span(PIECE_CELLS.NFR8, 1), span(PIECE_CELLS.NFR8, 2)],
    // "A cada 5 pecas, Hard Drop travado por 2 s."
    deficiency: [m('hugo').hardDropLock!.every, m('hugo').hardDropLock!.seconds],
  },
  ivo: {
    // "Encaixe alinhado ganha +40% de atrito."
    passive: [up(m('ivo').gridSnap!.frictionMul)],
    // "Realinha 2 blocos ..."
    supreme: [SUPREME.ivo.realignCount],
    // "Encaixe torto faz a torre tremer por 2 s."
    deficiency: [m('ivo').gridSnap!.tremorSeconds],
  },
  zeno: {
    passive: [],
    supreme: [],
    // "meio bloco" nao tem algarismo; layoutShift = 0.5 fica fora da extracao.
    deficiency: [],
  },
  bento: {
    // "Blocos na metade de baixo da meta pesam +35%."
    passive: [up(m('bento').lowMassMul)],
    // "Volta a torre 3 s ..."
    supreme: [SUPREME.bento.rollbackSeconds],
    deficiency: [],
  },
  otto: {
    passive: [],
    supreme: [],
    // "A cada 6 pecas vem uma peca acoplada de 6 cubos."
    deficiency: [m('otto').megaPieceEvery, PIECE_CELLS.MEGA6.length],
  },
  dimas: {
    // "1 escudo por partida anula a 1a magia dark recebida."
    passive: [m('dimas').shields, m('dimas').shields],
    supreme: [],
    // "Perdeu bloco: as 2 proximas pecas caem 25% mais rapido."
    deficiency: [m('dimas').lostBlockPenaltyPieces, up(m('dimas').lostBlockPenaltyFallMul)],
  },
  ciro: {
    passive: [],
    supreme: [],
    // "Precisa de +0,25 s de estabilidade na chegada."
    deficiency: [m('ciro').finishHoldExtraSeconds],
  },
  jonas: {
    // "A cada 4 pousos, a abracadeira firma o bloco por 1,5 s."
    passive: [m('jonas').cableTie!.every, m('jonas').cableTie!.seconds],
    // "Doma a propria torre por 3 s ..."
    supreme: [SUPREME.jonas.organizeSeconds],
    // "A cada 10 pousos, ... comandos travados por 0,8 s."
    deficiency: [m('jonas').maintAlert!.every, m('jonas').maintAlert!.seconds],
  },
  yara: {
    // "Blocos pousados ganham +25% de atrito ..."
    passive: [up(m('yara').landFrictionMul)],
    // "Blinda a obra com 1 escudo ..."
    supreme: [SUPREME.yara.maxShields],
    // "... hard drop 30% mais lento."
    deficiency: [down(m('yara').hardDropMul)],
  },
  nilo: {
    // "Vê 2 peças na fila antes de decidir."
    passive: [m('nilo').previewCount],
    // "... a peça do alvo sobe 3 m ..."
    supreme: [SUPREME.nilo.liftMeters],
    // "... espera entre movimentos 15% maior."
    deficiency: [up(m('nilo').inputCooldownMul)],
  },
  lia: {
    // "Cada pouso conta +50% para a carga da magia."
    passive: [up(m('lia').chargeMul)],
    supreme: [],
    // "... soft drop 25% mais lento."
    deficiency: [down(m('lia').softDropMul)],
  },
  rita: {
    // "Girar a peça espera 40% menos."
    passive: [down(m('rita').rotateCooldownMul)],
    supreme: [],
    // "... a peça nasce 1 m mais perto da torre."
    deficiency: [m('rita').spawnLowerMeters],
  },
  ari: {
    passive: [],
    // "As próximas 2 peças ... por 3 s."
    supreme: [SUPREME.ari.autopilotPieces, SUPREME.ari.injectionSeconds],
    deficiency: [],
  },
  vera: {
    passive: [],
    // "... hard drop travado por 2 s."
    supreme: [SUPREME.vera.signatureSeconds],
    deficiency: [],
  },
  felix: {
    // "... soma 50% de um pouso à carga da magia."
    passive: [m('felix').lostChargeRefund * 100],
    supreme: [],
    // "... cada peça nova fica 0,2 s com os comandos travados."
    deficiency: [m('felix').spawnLockSeconds],
  },
  gilda: {
    // "A cada 12 pousos, ... (guarda no máximo 1)."
    passive: [m('gilda').shieldEvery!.every, m('gilda').shieldEvery!.max],
    supreme: [],
    // "... mover espera 25% mais."
    deficiency: [up(m('gilda').moveCooldownMul)],
  },
  pedro: {
    // "... soft drop 50% mais rápido."
    passive: [up(m('pedro').softDropMul)],
    // "... a peça da vez e as 2 seguintes caem 40% mais devagar ... cai 50% mais rápido por 4 s."
    supreme: [SUPREME.pedro.slowNext, down(SUPREME.pedro.slowMul), up(SUPREME.pedro.fastMul), SUPREME.pedro.fastSeconds],
    // "... cada pouso conta 20% menos para a carga da magia."
    deficiency: [down(m('pedro').chargeMul)],
  },
  olga: {
    // "... magia dark com prazo dura 50% menos."
    passive: [down(m('olga').darkDurationMul)],
    // "... mover e girar esperam o dobro por 4 s."
    supreme: [SUPREME.olga.slowInputSeconds],
    // "... a recarga leva 50% mais tempo."
    deficiency: [up(m('olga').magicCooldownMul)],
  },
  mara: {
    // "... o vento empurra a torre dela 60% menos."
    passive: [down(m('mara').windMul)],
    // "... rajada de vento na torre dele por 3 s."
    supreme: [SUPREME.mara.gustSeconds],
    deficiency: [],
  },
  raul: {
    // "... já adianta 1 pouso da próxima carga."
    passive: [m('raul').hitCommission],
    // "... perde 1 cubo ... ganha 1 cubo."
    supreme: [SUPREME.raul.discountCells, SUPREME.raul.bundleCells],
    // "... nasce 1 m fora do centro ..."
    deficiency: [m('raul').spawnOffset],
  },
  caio: {
    // "... mover a peça espera 35% menos."
    passive: [down(m('caio').moveCooldownMul)],
    // "... desce até 1 m acima da torre ..."
    supreme: [SUPREME.caio.shortcutMeters],
    // "... girar a peça espera 30% mais."
    deficiency: [up(m('caio').rotateCooldownMul)],
  },
};

/** "1,2" -> 1.2 ; "2x2x2" -> 2, 2, 2 ; "1a" -> 1. */
const numbersIn = (text: string) => (text.match(/\d+(?:,\d+)?/g) ?? []).map((s) => Number(s.replace(',', '.')));
const round = (n: number) => Math.round(n * 1000) / 1000;

describe('numeros dos textos de habilidade = valores do codigo', () => {
  it('todo personagem e toda habilidade tem fontes declaradas', () => {
    expect(Object.keys(SOURCES).sort()).toEqual(ROSTER.map((c) => c.id).sort());
  });

  it('o extrator le virgula decimal, NxNxN e ordinal', () => {
    expect(numbersIn('por 1,2 s; NFR 2x2x2; a 1a magia; +15%')).toEqual([1.2, 2, 2, 2, 1, 15]);
  });

  for (const c of ROSTER) {
    for (const slot of ['passive', 'supreme', 'deficiency'] as const) {
      const key = `${c.id}.${slot}`;
      const text = c[slot].text;
      it(`${key}: "${text}"`, () => {
        const sources = SOURCES[c.id]?.[slot];
        expect(sources, `${key}: sem fontes declaradas em SOURCES`).toBeDefined();
        expect(numbersIn(text)).toEqual(sources!.map(round));
      });
    }
  }
});
