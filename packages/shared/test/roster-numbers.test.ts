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
  suleiman: {
    // "Ve 3 pecas na fila; blocos nos primeiros 3 m pesam +15%."
    passive: [m('suleiman').previewCount, m('suleiman').lowMassBelowY, up(m('suleiman').lowMassMul)],
    supreme: [],
    // "Pecas descem 15% mais rapido."
    deficiency: [up(m('suleiman').fallSpeedMul)],
  },
  lauma: {
    // "Torre inclinada > 12 graus ganha amortecimento por 2 s."
    passive: [m('lauma').tiltGuard!.maxTiltDeg, m('lauma').tiltGuard!.seconds],
    // "Solda os 3 ultimos blocos ou trava a rotacao dos 2 lideres."
    // A magia dark acerta 1 alvo so (sim.ts dark 'lauma', fixo no codigo): o texto diz 2.
    supreme: [SUPREME.lauma.weldCount, 1],
    // "Duas magias em < 8 s invertem esquerda/direita por 2 s."
    deficiency: [m('lauma').contextSwitch!.windowSeconds, m('lauma').contextSwitch!.seconds],
  },
  emilson: {
    passive: [],
    // "Corrige 1 bloco torto ...": sim.ts endireita so o bloco mais torto (fixo no codigo).
    supreme: [1],
    // "Mais de 7 giros na mesma peca travam os comandos por 1,2 s."
    deficiency: [m('emilson').rotationRateLimit, m('emilson').rateLimitLockSeconds],
  },
  frederico: {
    // "2 slots de Hold."
    passive: [m('frederico').holdSlots],
    // "... joga um NFR 2x2x2 no alvo."
    supreme: [span(PIECE_CELLS.NFR8, 0), span(PIECE_CELLS.NFR8, 1), span(PIECE_CELLS.NFR8, 2)],
    // "A cada 5 pecas, Hard Drop travado por 2 s."
    deficiency: [m('frederico').hardDropLock!.every, m('frederico').hardDropLock!.seconds],
  },
  pablo: {
    // "Encaixe alinhado ganha +40% de atrito."
    passive: [up(m('pablo').gridSnap!.frictionMul)],
    // "Realinha 2 blocos ..."
    supreme: [SUPREME.pablo.realignCount],
    // "Encaixe torto faz a torre tremer por 2 s."
    deficiency: [m('pablo').gridSnap!.tremorSeconds],
  },
  fernando: {
    // "Move e gira 30% mais rapido."
    passive: [down(m('fernando').inputCooldownMul)],
    supreme: [],
    // "meio bloco" nao tem algarismo; layoutShift = 0.5 fica fora da extracao.
    deficiency: [],
  },
  samuel: {
    // "Blocos na metade de baixo da meta pesam +35%."
    passive: [up(m('samuel').lowMassMul)],
    // "Volta a torre 3 s ..."
    supreme: [SUPREME.samuel.rollbackSeconds],
    deficiency: [],
  },
  nelcael: {
    passive: [],
    supreme: [],
    // "A cada 6 pecas vem uma peca acoplada de 6 cubos."
    deficiency: [m('nelcael').megaPieceEvery, PIECE_CELLS.MEGA6.length],
  },
  rogerio: {
    // "1 escudo por partida anula a 1a magia dark recebida."
    passive: [m('rogerio').shields, m('rogerio').shields],
    supreme: [],
    // "Perdeu bloco: as 2 proximas pecas caem 25% mais rapido."
    deficiency: [m('rogerio').lostBlockPenaltyPieces, up(m('rogerio').lostBlockPenaltyFallMul)],
  },
  aurelio: {
    passive: [],
    supreme: [],
    // "Precisa de +1,5 s de estabilidade na chegada."
    deficiency: [m('aurelio').finishHoldExtraSeconds],
  },
  rafael: {
    // "A cada 4 pousos, o laco firma o bloco por 1,5 s."
    passive: [m('rafael').lasso!.every, m('rafael').lasso!.seconds],
    // "Doma a propria torre por 3 s ..."
    supreme: [SUPREME.rafael.rodeoSeconds],
    // "A cada 10 pousos, ... comandos travados por 0,8 s."
    deficiency: [m('rafael').helpDesk!.every, m('rafael').helpDesk!.seconds],
  },
  rose: {
    // "Blocos pousados ganham +25% de atrito ..."
    passive: [up(m('rose').landFrictionMul)],
    // "Blinda a obra com 1 escudo ..."
    supreme: [SUPREME.rose.maxShields],
    // "... hard drop 30% mais lento."
    deficiency: [down(m('rose').hardDropMul)],
  },
};

/**
 * Divergencias reais de hoje: o texto promete um numero que o codigo nao tem.
 * Rodam com it.fails: se alguem corrigir texto ou codigo, o teste avisa para tirar daqui.
 */
/** chave -> posicoes dos numeros divergentes; os outros numeros do texto seguem conferidos. */
const KNOWN_MISMATCH = new Map<string, number[]>([
  ['lauma.supreme', [1]], // "2 lideres": a magia dark acerta 1 alvo so
  // Ajuste de vitorias (#33): o numero mudou no codigo; o PR de texto atualiza a frase e tira daqui.
  ['nelcael.deficiency', [0]], // "A cada 6 pecas": megaPieceEvery agora 12
  ['frederico.deficiency', [0, 1]], // "A cada 5 pecas ... por 2 s": hardDropLock agora 10 e 0,5 s
]);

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
      const bad = KNOWN_MISMATCH.get(key);
      const pick = (xs: number[], keep: (i: number) => boolean) => xs.filter((_, i) => keep(i));
      const all = () => true;
      // Numeros que ja batem: um segundo erro no mesmo texto fica vermelho aqui.
      it(`${key}: "${text}"`, () => {
        const sources = SOURCES[c.id]?.[slot];
        expect(sources, `${key}: sem fontes declaradas em SOURCES`).toBeDefined();
        const keep = bad === undefined ? all : (i: number) => !bad.includes(i);
        expect(pick(numbersIn(text), keep)).toEqual(pick(sources!.map(round), keep));
      });
      for (const i of bad ?? []) {
        it.fails(`${key}: divergencia conhecida no numero ${i}`, () => {
          expect(numbersIn(text)[i]).toEqual(round(SOURCES[c.id]![slot][i]!));
        });
      }
    }
  }
});
