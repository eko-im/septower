/**
 * SSOT do elenco. Os numeros aqui sao lidos pela simulacao (sim.ts).
 * `implemented.sim`: o efeito muda fisica/controle/estado e tem teste que falha sem ele.
 * `implemented.ui`: arena ou controle desenha o efeito; regra e prova em apps/arena/test/roster-ui.test.ts.
 */
import type { PieceKind } from './pieces.js';

export type CharacterId =
  | 'dorval' | 'brisa' | 'tavio' | 'hugo' | 'ivo'
  | 'zeno' | 'bento' | 'otto' | 'dimas' | 'ciro' | 'jonas' | 'yara'
  | 'nilo' | 'lia' | 'rita' | 'ari'
  | 'vera' | 'felix' | 'gilda' | 'pedro'
  | 'olga' | 'mara' | 'raul' | 'caio';

export interface Modifiers {
  previewCount: number;
  holdSlots: number;
  /** Multiplicador da velocidade de queda base. */
  fallSpeedMul: number;
  /** Multiplicador dos ticks de espera entre inputs (menor = mais rapido). */
  inputCooldownMul: number;
  /** Massa extra para blocos que pousam abaixo de `lowMassBelowY`. */
  lowMassMul: number;
  lowMassBelowY: number;
  /** Rotacoes maximas na mesma peca antes do "HTTP 429". 0 = sem limite. */
  rotationRateLimit: number;
  rateLimitLockSeconds: number;
  /** Segundos extras de estabilidade exigidos na linha de chegada (Corrida). */
  finishHoldExtraSeconds: number;
  /** Apos perder bloco, quantas proximas pecas caem mais rapido e quanto. */
  lostBlockPenaltyPieces: number;
  lostBlockPenaltyFallMul: number;
  /** A cada N pecas, a proxima vira MEGA6. 0 = nunca. */
  megaPieceEvery: number;
  /** Brisa: torre inclinada acima de maxTiltDeg ganha amortecimento por `seconds`. Ver docs/0002. */
  tiltGuard: {
    maxTiltDeg: number; seconds: number; cooldownSeconds: number; linearDamping: number; angularDamping: number;
  } | null;
  /** Ivo: pouso alinhado ao apoio (grade de 0,5 m, folga `tolerance`) = mais atrito; torto = tremor. */
  gridSnap: {
    tolerance: number; frictionMul: number; tremorSeconds: number;
    /** Mudanca de velocidade lateral (m/s) por pulso, sinal alternado. */
    tremorImpulse: number; tremorPeriodTicks: number;
  } | null;
  /** Multiplicador da espera entre inputs quando a torre passa de lowMassLimit (Otto). */
  highCooldownMul: number;
  /** A cada `every` pecas, hard drop ignorado nos primeiros `seconds` da queda (Hugo). */
  hardDropLock: { every: number; seconds: number } | null;
  /** Bento: flag permanente 'json-terminal' (so desenho). */
  jsonTerminal: boolean;
  /** Ciro: flag 'stress:<id>' em corpos de todas as torres com giro > angularSpeed (rad/s). */
  stressVision: { angularSpeed: number; holdSeconds: number } | null;
  /** Brisa: 2 magias dark recebidas com menos de `windowSeconds` entre elas invertem dx por `seconds`. */
  contextSwitch: { windowSeconds: number; seconds: number } | null;
  /** Zeno: ao receber magia dark, a peca ativa pula isto em +x (ou -x). 0 = nunca. */
  layoutShift: number;
  /** Dimas: magias dark recebidas anuladas por partida. */
  shields: number;
  /** Jonas: a cada `every` pousos, o bloco que pousou ganha amortecimento por `seconds` (abracadeira). */
  cableTie: { every: number; seconds: number; linearDamping: number; angularDamping: number } | null;
  /** Jonas: a cada `every` pousos, comandos travados por `seconds` (lockedTicks). */
  maintAlert: { every: number; seconds: number } | null;
  /** Jonas: a magia dark (cabo) leva a peca ativa do rival para o meio do pedestal. false = a dark nao move nada. */
  rivalPull: boolean;
  /** Yara: a magia light da 1 escudo. false = a light nao da escudo (a carga e gasta). */
  selfShield: boolean;
  /** Yara: multiplicador do atrito no pouso. */
  landFrictionMul: number;
  /** Yara: multiplicador da velocidade do hard drop. */
  hardDropMul: number;
  /** Lia: multiplicador do progresso de carga de magia por pouso. */
  chargeMul: number;
  /** Lia: multiplicador da velocidade do soft drop. */
  softDropMul: number;
  /** Rita: multiplicador da espera depois de girar (so girar; mover nao muda). */
  rotateCooldownMul: number;
  /** Rita: a peca nasce estes metros mais perto da torre. */
  spawnLowerMeters: number;
  /** Ari: a peca nasce no giro do melhor encaixe (Autocompletar). */
  autoOrient: boolean;
  /** Vera: a partida comeca com esta peca no hold (slot 0). null = hold vazio. */
  startHold: PieceKind | null;
  /** Felix: bloco perdido soma esta fracao de um pouso a carga da magia. 0 = nada. */
  lostChargeRefund: number;
  /** Felix: comandos travados por estes segundos quando a peca nasce. 0 = nunca. */
  spawnLockSeconds: number;
  /** Gilda: a cada `every` pousos, +1 escudo contra magia dark (guarda no maximo `max`). */
  shieldEvery: { every: number; max: number } | null;
  /** Gilda: multiplicador da espera depois de mover (so mover; girar nao muda). */
  moveCooldownMul: number;
  /** Olga: multiplicador da duracao das magias dark recebidas (efeito com prazo, trava, queda rapida). */
  darkDurationMul: number;
  /** Olga: multiplicador da recarga da magia depois de lancar. */
  magicCooldownMul: number;
  /** Mara: multiplicador da forca do vento (e da rajada da dark dela) na torre da vaga. */
  windMul: number;
  /** Mara: quartos de volta (z) que cada peca nova nasce girada a mais que a anterior. 0 = no giro da tabela. */
  spawnSpin: number;
  /** Raul: magia dark que acerta o rival (nem anulada nem devolvida) ja soma estes pousos a proxima carga. 0 = nada. */
  hitCommission: number;
  /** Raul: a peca nasce estes metros fora do centro, um lado a cada peca. 0 = no centro. */
  spawnOffset: number;
}

export const DEFAULT_MODIFIERS: Modifiers = {
  previewCount: 1,
  holdSlots: 1,
  fallSpeedMul: 1,
  inputCooldownMul: 1,
  lowMassMul: 1,
  lowMassBelowY: 0,
  rotationRateLimit: 0,
  rateLimitLockSeconds: 0,
  finishHoldExtraSeconds: 0,
  lostBlockPenaltyPieces: 0,
  lostBlockPenaltyFallMul: 1,
  megaPieceEvery: 0,
  tiltGuard: null,
  gridSnap: null,
  highCooldownMul: 1,
  hardDropLock: null,
  jsonTerminal: false,
  stressVision: null,
  contextSwitch: null,
  layoutShift: 0,
  shields: 0,
  cableTie: null,
  maintAlert: null,
  rivalPull: true,
  selfShield: true,
  landFrictionMul: 1,
  hardDropMul: 1,
  chargeMul: 1,
  softDropMul: 1,
  rotateCooldownMul: 1,
  spawnLowerMeters: 0,
  autoOrient: false,
  startHold: null,
  lostChargeRefund: 0,
  spawnLockSeconds: 0,
  shieldEvery: null,
  moveCooldownMul: 1,
  darkDurationMul: 1,
  magicCooldownMul: 1,
  windMul: 1,
  spawnSpin: 0,
  hitCommission: 0,
  spawnOffset: 0,
};

/** Numeros dos supremos (docs/0002 secao 4). Lidos por sim.ts. */
export const SUPREME = {
  brisa: { weldCount: 3, rotationLockSeconds: 4 },
  tavio: { fakePreviewSeconds: 6 },
  ivo: { realignCount: 2, lowContrastSeconds: 6 },
  zeno: { phaseSeconds: 1, pushSpeed: 2 },
  bento: { rollbackSeconds: 3, freezeSeconds: 1.5, freezeSeconds3D: 1 },
  otto: { bridgeSeconds: 4, corsSeconds: 2 },
  // CA-05: trava de 1,2 s = 56% da vida da peca na Sexta 18h (2,13 s); 3 s travava a peca inteira.
  dimas: { laserSeconds: 8, statusModalSeconds: 1.2 },
  ciro: { qualityGateBlocks: 3, jellyFriction: 0.1 },
  jonas: { organizeSeconds: 3 },
  yara: { maxShields: 1, darkPiece: 'S' },
  /** Nilo: a light troca a proxima peca por esta; a dark sobe a peca ativa do alvo `liftMeters` (se couber). */
  nilo: { lightPiece: 'O', liftMeters: 3 },
  /** Lia: a dark gira a peca ativa do alvo 90 graus em z (se couber). A light troca a peca da vez pela 1a da fila. */
  lia: { darkTurns: 1 },
  /** Ari: a light leva `autopilotPieces` pecas ao melhor encaixe em hard drop; a dark troca esquerda e direita do alvo por `injectionSeconds`. */
  ari: { autopilotPieces: 2, injectionSeconds: 3 },
  /** Vera: a dark trava o hard drop da peca ativa do alvo por `signatureSeconds`; a light arquiva as magias dark da propria vaga. */
  vera: { signatureSeconds: 2 },
  /** Felix: a light faz os blocos ja pousados pesarem `ballastMul` vezes a densidade base (texto: "o dobro"); a dark tira a carga da magia do alvo. */
  felix: { ballastMul: 2 },
  /** Pedro: a light faz a peca da vez e as `slowNext` seguintes cairem a `slowMul` da velocidade; a dark faz a peca do alvo cair a `fastMul` por `fastSeconds`. */
  pedro: { slowNext: 2, slowMul: 0.6, fastMul: 1.5, fastSeconds: 4 },
  /** Olga: a light devolve a proxima magia dark recebida; a dark multiplica por `slowInputMul` (texto: "o dobro") a espera de mover e girar do alvo por `slowInputSeconds`. */
  olga: { slowInputMul: 2, slowInputSeconds: 4 },
  /** Mara: a light faz a proxima peca ser a padrao que melhor encaixa na torre; a dark soma `gustForce` N de vento por celula na torre do alvo por `gustSeconds`. */
  mara: { gustSeconds: 3, gustForce: 1.5 },
  /** Raul: a light tira `discountCells` cubos da peca da vez (sem parti-la); a dark cola `bundleCells` cubos na peca ativa do alvo. */
  raul: { discountCells: 1, bundleCells: 1 },
  /** Caio: a light desce a peca da vez ate `shortcutMeters` acima do topo da torre; a dark da `bumpSpeed` m/s para cima em todo bloco pousado do alvo. */
  caio: { shortcutMeters: 1, bumpSpeed: 2 },
} as const;

export interface Ability {
  name: string;
  text: string;
  implemented: { sim: boolean; ui: boolean };
}

export interface Character {
  id: CharacterId;
  name: string;
  role: string;
  title: string;
  /** Uma linha de sabor no card do celular (so texto; nao muda efeito). */
  flavor?: string;
  passive: Ability;
  supreme: Ability;
  deficiency: Ability;
  modifiers: Partial<Modifiers>;
}

export const ROSTER: readonly Character[] = [
  {
    id: 'dorval', name: 'Dorval', role: 'CEO', title: 'O Visionário do Escopo Infinito',
    flavor: 'Enquanto a primeira peça pousa, ele já faz planos para a terceira.',
    passive: { name: 'Visão de Longo Prazo', text: 'Vê 3 peças na fila; blocos nos primeiros 3 m pesam +15%.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Pivot de Segunda de Manhã', text: 'A próxima peça do alvo vira um MEGA6, o monólito.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Precisava pra Ontem', text: 'Peças descem 15% mais rápido.', implemented: { sim: true, ui: true } },
    modifiers: { previewCount: 3, lowMassMul: 1.15, lowMassBelowY: 3, fallSpeedMul: 1.15 },
  },
  {
    id: 'brisa', name: 'Brisa', role: 'Manager', title: 'A Maestrina do Alinhamento',
    flavor: 'Quando a torre perde o compasso, a maestrina rege até o balanço.',
    passive: { name: 'Gestão de Crise', text: 'Torre torta além de 12 graus? Ela segura firme por 2 s.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Daily Surpresa', text: 'Solda os 3 últimos blocos ou trava o giro de 1 alvo escolhido.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Reunião em Cima de Reunião', text: 'Duas magias em menos de 8 s: esquerda e direita trocam por 2 s.', implemented: { sim: true, ui: true } },
    modifiers: {
      tiltGuard: { maxTiltDeg: 12, seconds: 2, cooldownSeconds: 12, linearDamping: 2, angularDamping: 6 },
      contextSwitch: { windowSeconds: 8, seconds: 2 },
    },
  },
  {
    id: 'tavio', name: 'Tavio', role: 'ai-ops', title: 'O Domador de Enxames de Robôs',
    flavor: 'A sombra ensaia o encaixe. Quem dá a última palavra é você.',
    passive: { name: 'Copiloto Heurístico', text: 'Ao receber uma peça, vê a sombra do encaixe sugerido.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Orquestração Swarm', text: 'Corrige 1 bloco torto ou esconde a fila dos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'HTTP 429 Rate Limit', text: 'Mais de 7 giros na mesma peça: os robôs pedem 1,2 s de pausa.', implemented: { sim: true, ui: true } },
    modifiers: { rotationRateLimit: 7, rateLimitLockSeconds: 1.2 },
  },
  {
    id: 'hugo', name: 'Hugo', role: 'PO', title: 'O Senhor do Backlog',
    flavor: 'Cabem duas peças na reserva. Até o plano B trouxe um plano B.',
    passive: { name: 'Backlog Priorizado', text: '2 slots de Hold: guarda duas peças para depois.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Repriorização do Backlog', text: 'Sua próxima peça vira viga reta, ou o alvo ganha um cubo NFR 2x2x2.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Revisão de ADR', text: 'A cada 10 peças, o hard drop espera a ADR por 0,5 s.', implemented: { sim: true, ui: true } },
    modifiers: { holdSlots: 2, hardDropLock: { every: 10, seconds: 0.5 } },
  },
  {
    id: 'ivo', name: 'Ivo', role: 'Designer', title: 'O Mestre do Pixel-Perfect',
    flavor: 'Se o pouso sai do alinhamento, a torre ensaia um passinho.',
    passive: { name: 'Snap to Grid', text: 'Encaixe alinhado ganha +40% de atrito.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Auto-Layout', text: 'Realinha 2 blocos ou tira o contraste dos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Perfeccionismo de 1 Pixel', text: 'Encaixe torto não passa: a torre treme por 2 s.', implemented: { sim: true, ui: true } },
    modifiers: {
      gridSnap: { tolerance: 0.05, frictionMul: 1.4, tremorSeconds: 2, tremorImpulse: 0.3, tremorPeriodTicks: 15 },
    },
  },
  {
    id: 'zeno', name: 'Zeno', role: 'dev-fe', title: 'O Velocista dos 120 Hz',
    flavor: 'Por um segundo de magia, a lateral do pedestal vira atalho.',
    passive: { name: 'Toque Rápido', text: 'Menor intervalo entre movimentos e giros.', implemented: { sim: true, ui: true } },
    supreme: { name: 'z-index: 99999', text: 'Atravessa a lateral ou empurra o topo do rival.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Cumulative Layout Shift', text: 'Ao levar magia, a peça pula meio bloco.', implemented: { sim: true, ui: true } },
    modifiers: { inputCooldownMul: 0.7, layoutShift: 0.5 },
  },
  {
    id: 'bento', name: 'Bento', role: 'dev-be', title: 'O Titã do Back-end',
    flavor: 'Os blocos que ficaram lembram onde estavam três segundos atrás. Os que caíram ficam fora da reprise.',
    passive: { name: 'Transação ACID', text: 'Nada cai pela metade: blocos na metade de baixo pesam +35%.', implemented: { sim: true, ui: true } },
    supreme: { name: 'ROLLBACK', text: 'Volta a torre 3 s no tempo, ou congela os comandos do alvo (GC).', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Terminal de Bolso', text: 'Controle em modo terminal JSON cinza.', implemented: { sim: true, ui: true } },
    modifiers: { lowMassMul: 1.35, lowMassBelowY: -1 /* -1 = metade da meta, resolvido na partida */, jsonTerminal: true },
  },
  {
    id: 'otto', name: 'Otto', role: 'dev-fs', title: 'O Canivete Suíço Full-Stack',
    flavor: 'Entre uma coluna e outra, o vazio estava só esperando uma ponte.',
    passive: { name: 'Do Banco ao Botão', text: 'Base mais pesada, topo mais ágil.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Conserto Relâmpago', text: 'Faz uma ponte entre colunas, ou manda CORS nos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Aproveita que Já Tá Mexendo', text: 'A cada 12 peças vem uma peça acoplada de 6 cubos.', implemented: { sim: true, ui: true } },
    modifiers: { megaPieceEvery: 12, lowMassMul: 1.2, lowMassBelowY: -1, highCooldownMul: 1 / 1.2 },
  },
  {
    id: 'dimas', name: 'Dimas', role: 'PM', title: 'O Guardião do Cronograma',
    flavor: 'O laser risca uma linha no ar. A gravidade não assina o relatório.',
    passive: { name: 'Mitigação de Risco', text: '1 escudo por partida anula a 1ª magia dark recebida.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Cobrança de Status', text: 'Guia laser, ou um Status Report na tela dos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Atraso no Caminho Crítico', text: 'Perdeu bloco: as 2 próximas peças caem 25% mais rápido.', implemented: { sim: true, ui: true } },
    modifiers: { lostBlockPenaltyPieces: 2, lostBlockPenaltyFallMul: 1.25, shields: 1 },
  },
  {
    id: 'ciro', name: 'Ciro', role: 'QA', title: 'O Caçador de Edge Cases',
    flavor: 'Um bloco gira depressa. O detetive já tem uma pista.',
    passive: { name: 'Raio-X de Qualidade', text: 'Destaca blocos que giram depressa nas torres.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Achei o Bug!', text: 'Liga o Quality Gate, ou manda uma peça de gelatina ao alvo.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Suíte de Regressão', text: 'Precisa de +0,25 s de estabilidade na chegada.', implemented: { sim: true, ui: true } },
    modifiers: { finishHoldExtraSeconds: 0.25, stressVision: { angularSpeed: 1.5, holdSeconds: 0.5 } },
  },
  {
    id: 'jonas', name: 'Jonas', role: 'infra', title: 'O Organizador de Cabos',
    flavor: 'Infra boa ninguém nota: no quarto pouso, a abraçadeira firma o bloco da vez.',
    passive: { name: 'Abraçadeira Certeira', text: 'A cada 4 pousos, a abraçadeira firma o bloco por 1,5 s.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Organização de Cabos', text: 'Arruma a própria torre por 3 s ou puxa pelo cabo a peça do rival pro meio.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Chamado Urgente', text: 'A cada 10 pousos, dispara o alerta de manutenção: comandos travados por 0,8 s.', implemented: { sim: true, ui: true } },
    modifiers: {
      cableTie: { every: 4, seconds: 1.5, linearDamping: 2, angularDamping: 6 },
      maintAlert: { every: 10, seconds: 0.8 },
    },
  },
  {
    id: 'yara', name: 'Yara', role: 'arquiteta', title: 'A Arquiteta da Torre Perfeita',
    flavor: 'A planta é do rival. O S é por conta da Yara.',
    passive: { name: 'Cálculo Estrutural', text: 'Blocos pousados ganham +25% de atrito: a estrutura fica firme.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Planta Aprovada', text: 'Blinda a obra com 1 escudo ou manda ao rival uma peça S fora do projeto.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Acabamento Impecável', text: 'Capricha em cada detalhe: hard drop 30% mais lento.', implemented: { sim: true, ui: true } },
    modifiers: { landFrictionMul: 1.25, hardDropMul: 0.7 },
  },
  {
    id: 'nilo', name: 'Nilo', role: 'SA', title: 'O Mestre do Depende',
    flavor: 'Pergunte qualquer coisa: a resposta começa com «depende» e termina num diagrama.',
    passive: { name: 'Desenho de Solução', text: 'Vê 2 peças na fila antes de decidir.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Prova de Conceito', text: 'Sua próxima peça vira um bloco O, ou a peça do alvo sobe 3 m para refazer o desenho.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Comitê de Arquitetura', text: 'Cada passo passa pelo comitê: espera entre movimentos 15% maior.', implemented: { sim: true, ui: true } },
    modifiers: { previewCount: 2, inputCooldownMul: 1.15 },
  },
  {
    id: 'lia', name: 'Lia', role: 'BA', title: 'A Tradutora de Requisitos',
    flavor: 'Ela pergunta «por quê?» cinco vezes. A torre agradece.',
    passive: { name: 'Requisito Bem Escrito', text: 'Cada pouso conta +25% para a carga da magia.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Mudança de Requisito', text: 'Troca a peça da vez pela próxima da fila, ou faz a peça do alvo girar.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Só Mais um Detalhe', text: 'Ela lê tudo com calma: soft drop 25% mais lento.', implemented: { sim: true, ui: true } },
    modifiers: { chargeMul: 1.25, softDropMul: 0.75 },
  },
  {
    id: 'rita', name: 'Rita', role: 'suporte', title: 'A Voz do Chamado',
    flavor: 'Já tentou desligar e ligar de novo? Ela já. Duas vezes, com print.',
    passive: { name: 'Script Pronto', text: 'Girar a peça espera 40% menos.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Acesso Remoto', text: 'Assume a própria tela e põe a peça no melhor encaixe, ou transfere a peça do alvo para o hold dele.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Plantão Lotado', text: 'O chamado não para de chegar: a peça nasce 1 m mais perto da torre.', implemented: { sim: true, ui: true } },
    modifiers: { rotateCooldownMul: 0.6, spawnLowerMeters: 1 },
  },
  {
    id: 'ari', name: 'Ari', role: 'IA', title: 'O Agente Autônomo',
    flavor: 'Responde em 0,2 s, com toda a confiança. Às vezes até acerta.',
    passive: { name: 'Autocompletar', text: 'Toda peça já nasce girada para o melhor encaixe.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Piloto Automático', text: 'As próximas 2 peças vão sozinhas ao melhor encaixe e caem, ou injeta um prompt no alvo: esquerda e direita trocadas por 3 s.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Janela de Contexto', text: 'Esquece o que guardou: não tem hold.', implemented: { sim: true, ui: true } },
    modifiers: { autoOrient: true, holdSlots: 0 },
  },
  {
    id: 'vera', name: 'Vera', role: 'administrativo', title: 'A Guardiã do Arquivo',
    flavor: 'Tem formulário para tudo. Inclusive para pedir formulário.',
    passive: { name: 'Arquivo Organizado', text: 'Começa a partida com uma peça O guardada no hold.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Carimbo e Assinatura', text: 'Arquiva as magias dark da própria vaga, ou exige assinatura no alvo: hard drop travado por 2 s.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Aguardando Protocolo', text: 'A próxima peça só sai depois do protocolo: não vê a fila.', implemented: { sim: true, ui: true } },
    modifiers: { startHold: 'O', previewCount: 0 },
  },
  {
    id: 'felix', name: 'Félix', role: 'financeiro', title: 'O Tesoureiro da Torre',
    flavor: 'Toda peça tem centro de custo. Até a que caiu.',
    passive: { name: 'Estorno', text: 'Bloco perdido vira estorno: soma 50% de um pouso à carga da magia.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Ajuste Orçamentário', text: 'Põe lastro na torre (os blocos pousados pesam o dobro), ou corta a verba do alvo: ele perde a carga da magia e o que já juntou.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Dupla Conferência', text: 'Confere tudo duas vezes: cada peça nova fica 0,2 s com os comandos travados.', implemented: { sim: true, ui: true } },
    modifiers: { lostChargeRefund: 0.5, spawnLockSeconds: 0.2 },
  },
  {
    id: 'gilda', name: 'Gilda', role: 'contábil', title: 'A Senhora do Livro-Razão',
    flavor: 'Se não bate no centavo, o balanço não fecha. E ela acha o centavo.',
    passive: { name: 'Provisão para Contingências', text: 'A cada 12 pousos, provisiona um escudo contra magia dark (guarda no máximo 1).', implemented: { sim: true, ui: true } },
    supreme: { name: 'Fechamento do Balanço', text: 'Fecha o balanço (todo bloco pousado para na hora), ou dá baixa no bloco mais alto do alvo, sem custar vida.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Partida Dobrada', text: 'Cada movimento tem débito e crédito: mover espera 25% mais.', implemented: { sim: true, ui: true } },
    modifiers: { shieldEvery: { every: 12, max: 1 }, moveCooldownMul: 1.25 },
  },
  {
    id: 'pedro', name: 'Pedro', role: 'contas a pagar', title: 'O Pagador em Dia',
    flavor: 'Nenhum boleto vence com ele. Alguns ele paga antes de chegar.',
    passive: { name: 'Pagamento Antecipado', text: 'Paga antes do vencimento: soft drop 50% mais rápido.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Renegociação de Prazo', text: 'Prorroga o vencimento (a peça da vez e as 2 seguintes caem 40% mais devagar), ou cobra juros do alvo: a peça dele cai 50% mais rápido por 4 s.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Fluxo de Aprovação', text: 'Todo pagamento passa por aprovação: cada pouso conta 20% menos para a carga da magia.', implemented: { sim: true, ui: true } },
    modifiers: { softDropMul: 1.5, chargeMul: 0.8 },
  },
  {
    id: 'olga', name: 'Olga', role: 'jurídico', title: 'A Doutora das Cláusulas',
    flavor: 'Lê o contrato inteiro, inclusive a letra miúda. Principalmente a letra miúda.',
    passive: { name: 'Recurso', text: 'Recorre de toda decisão: magia dark com prazo dura 50% menos.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Reconvenção', text: 'Prepara a reconvenção (a próxima magia dark que receber volta para quem lançou), ou pede prazo em dobro ao alvo: mover e girar esperam o dobro por 4 s.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Parecer Prévio', text: 'Toda magia passa por parecer: a recarga leva 50% mais tempo.', implemented: { sim: true, ui: true } },
    modifiers: { darkDurationMul: 0.5, magicCooldownMul: 1.5 },
  },
  {
    id: 'mara', name: 'Mara', role: 'RH', title: 'A Guardiã do Clima',
    flavor: 'Tem uma dinâmica de quebra-gelo para cada reunião. Inclusive para a reunião sobre dinâmicas.',
    passive: { name: 'Pesquisa de Clima', text: 'Mede o clima antes: o vento empurra a torre dela 60% menos.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Recrutamento e Seleção', text: 'Recruta a peça certa (a próxima é a que melhor encaixa na torre), ou deixa o clima tenso no alvo: rajada de vento na torre dele por 3 s.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Dinâmica de Grupo', text: 'Cada peça nova chega numa dinâmica diferente: nasce girada um quarto de volta a mais que a anterior.', implemented: { sim: true, ui: true } },
    modifiers: { windMul: 0.4, spawnSpin: 1 },
  },
  {
    id: 'raul', name: 'Raul', role: 'comercial', title: 'O Rei do Fechamento',
    flavor: 'Fecha negócio até no elevador. E ainda oferece a garantia estendida.',
    passive: { name: 'Comissão', text: 'Cada magia dark que acerta o rival já adianta 1 pouso da próxima carga.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Proposta Irrecusável', text: 'Dá desconto (a peça da vez perde 1 cubo), ou faz venda casada no alvo: a peça dele ganha 1 cubo.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Prospecção Ativa', text: 'Sempre atrás de cliente novo: cada peça nasce 1 m fora do centro, um lado de cada vez.', implemented: { sim: true, ui: true } },
    modifiers: { hitCommission: 1, spawnOffset: 1 },
  },
  {
    id: 'caio', name: 'Caio', role: 'representante', title: 'O Viajante do Mostruário',
    flavor: 'Conhece todo posto de estrada do estado, e o café de cada um.',
    passive: { name: 'Pé na Estrada', text: 'Vive na estrada: mover a peça espera 35% menos.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Rota de Visitas', text: 'Pega o atalho (a peça da vez desce até 1 m acima da torre), ou manda o alvo pela estrada esburacada: a torre dele leva um solavanco.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Mala de Amostras', text: 'Carrega o mostruário inteiro: girar a peça espera 30% mais.', implemented: { sim: true, ui: true } },
    modifiers: { moveCooldownMul: 0.65, rotateCooldownMul: 1.3 },
  },
];

export function getCharacter(id: CharacterId): Character {
  const c = ROSTER.find((r) => r.id === id);
  if (!c) throw new Error(`personagem desconhecido: ${id}`);
  return c;
}

export function resolveModifiers(id: CharacterId | null): Modifiers {
  return id ? { ...DEFAULT_MODIFIERS, ...getCharacter(id).modifiers } : { ...DEFAULT_MODIFIERS };
}
