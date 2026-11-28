/**
 * SSOT do elenco. Os numeros aqui sao lidos pela simulacao (sim.ts).
 * `implemented.sim`: o efeito muda fisica/controle/estado e tem teste que falha sem ele.
 * `implemented.ui`: arena ou controle desenha o efeito; regra e prova em apps/arena/test/roster-ui.test.ts.
 */
export type CharacterId =
  | 'suleiman' | 'lauma' | 'emilson' | 'frederico' | 'pablo'
  | 'fernando' | 'samuel' | 'nelcael' | 'rogerio' | 'aurelio' | 'rafael' | 'rose';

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
  /** Lauma: torre inclinada acima de maxTiltDeg ganha amortecimento por `seconds`. Ver docs/0002. */
  tiltGuard: {
    maxTiltDeg: number; seconds: number; cooldownSeconds: number; linearDamping: number; angularDamping: number;
  } | null;
  /** Pablo: pouso alinhado ao apoio (grade de 0,5 m, folga `tolerance`) = mais atrito; torto = tremor. */
  gridSnap: {
    tolerance: number; frictionMul: number; tremorSeconds: number;
    /** Mudanca de velocidade lateral (m/s) por pulso, sinal alternado. */
    tremorImpulse: number; tremorPeriodTicks: number;
  } | null;
  /** Multiplicador da espera entre inputs quando a torre passa de lowMassLimit (Nelcael). */
  highCooldownMul: number;
  /** A cada `every` pecas, hard drop ignorado nos primeiros `seconds` da queda (Frederico). */
  hardDropLock: { every: number; seconds: number } | null;
  /** Samuel: flag permanente 'json-terminal' (so desenho). */
  jsonTerminal: boolean;
  /** Aurelio: flag 'stress:<id>' em corpos de todas as torres com giro > angularSpeed (rad/s). */
  stressVision: { angularSpeed: number; holdSeconds: number } | null;
  /** Lauma: 2 magias dark recebidas com menos de `windowSeconds` entre elas invertem dx por `seconds`. */
  contextSwitch: { windowSeconds: number; seconds: number } | null;
  /** Fernando: ao receber magia dark, a peca ativa pula isto em +x (ou -x). 0 = nunca. */
  layoutShift: number;
  /** Rogerio: magias dark recebidas anuladas por partida. */
  shields: number;
  /** Rafael: a cada `every` pousos, o bloco que pousou ganha amortecimento por `seconds` (laco). */
  lasso: { every: number; seconds: number; linearDamping: number; angularDamping: number } | null;
  /** Rafael: a cada `every` pousos, comandos travados por `seconds` (lockedTicks). */
  helpDesk: { every: number; seconds: number } | null;
  /** Rose: multiplicador do atrito no pouso. */
  landFrictionMul: number;
  /** Rose: multiplicador da velocidade do hard drop. */
  hardDropMul: number;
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
  lasso: null,
  helpDesk: null,
  landFrictionMul: 1,
  hardDropMul: 1,
};

/** Numeros dos supremos (docs/0002 secao 4). Lidos por sim.ts. */
export const SUPREME = {
  lauma: { weldCount: 3, rotationLockSeconds: 4 },
  emilson: { fakePreviewSeconds: 6 },
  pablo: { realignCount: 2, lowContrastSeconds: 6 },
  fernando: { phaseSeconds: 2, pushSpeed: 2 },
  samuel: { rollbackSeconds: 3, freezeSeconds: 1.5 },
  nelcael: { bridgeSeconds: 3, corsSeconds: 4 },
  rogerio: { laserSeconds: 8, statusModalSeconds: 3 },
  aurelio: { qualityGateBlocks: 3, jellyFriction: 0.1 },
  rafael: { rodeoSeconds: 3 },
  rose: { maxShields: 1, darkPiece: 'S' },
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
    id: 'suleiman', name: 'Suleiman', role: 'CEO', title: 'O Visionario do Escopo Infinito',
    flavor: 'Enquanto a primeira peça pousa, ele já faz planos para a terceira.',
    passive: { name: 'Visao de Longo Prazo', text: 'Ve 3 pecas na fila; blocos nos primeiros 3 m pesam +15%.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Pivot de Segunda de Manha', text: 'A próxima peça do alvo vira um monolito estrela.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Precisava pra Ontem', text: 'Pecas descem 15% mais rapido.', implemented: { sim: true, ui: true } },
    modifiers: { previewCount: 3, lowMassMul: 1.15, lowMassBelowY: 3, fallSpeedMul: 1.15 },
  },
  {
    id: 'lauma', name: 'Lauma', role: 'Manager', title: 'A Maestrina do Alinhamento',
    flavor: 'Quando a torre perde o compasso, a maestrina rege até o balanço.',
    passive: { name: 'Gestao de Crise', text: 'Torre inclinada > 12 graus ganha amortecimento por 2 s.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Daily Surpresa', text: 'Solda os 3 últimos blocos ou trava a rotação de 1 alvo escolhido.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Context Switching', text: 'Duas magias em < 8 s invertem esquerda/direita por 2 s.', implemented: { sim: true, ui: true } },
    modifiers: {
      tiltGuard: { maxTiltDeg: 12, seconds: 2, cooldownSeconds: 12, linearDamping: 2, angularDamping: 6 },
      contextSwitch: { windowSeconds: 8, seconds: 2 },
    },
  },
  {
    id: 'emilson', name: 'Emilson', role: 'ai-ops', title: 'O Domador de Enxames',
    flavor: 'A sombra ensaia o encaixe. Quem dá a última palavra é você.',
    passive: { name: 'Copiloto Heuristico', text: 'Ao receber uma peca, ve a sombra do encaixe sugerido.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Orquestracao Swarm', text: 'Corrige 1 bloco torto ou falsifica a previa dos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'HTTP 429 Rate Limit', text: 'Mais de 7 giros na mesma peca travam os comandos por 1,2 s.', implemented: { sim: true, ui: true } },
    modifiers: { rotationRateLimit: 7, rateLimitLockSeconds: 1.2 },
  },
  {
    id: 'frederico', name: 'Frederico', role: 'PO, SA', title: 'O Senhor do Backlog',
    flavor: 'Cabem duas peças na reserva. Até o plano B trouxe um plano B.',
    passive: { name: 'Backlog Priorizado', text: '2 slots de Hold.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Mudanca de Criterio de Aceite', text: 'Vira viga plana ou joga um NFR 2x2x2 no alvo.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Revisao de ADR', text: 'A cada 5 pecas, Hard Drop travado por 2 s.', implemented: { sim: true, ui: true } },
    modifiers: { holdSlots: 2, hardDropLock: { every: 10, seconds: 0.5 } },
  },
  {
    id: 'pablo', name: 'Pablo', role: 'UX/UI', title: 'O Monge do Pixel-Perfect',
    flavor: 'Se o pouso sai do alinhamento, a torre ensaia um passinho.',
    passive: { name: 'Snap to Grid', text: 'Encaixe alinhado ganha +40% de atrito.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Auto-Layout', text: 'Realinha 2 blocos ou tira o contraste dos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Fora da Grade', text: 'Encaixe torto faz a torre tremer por 2 s.', implemented: { sim: true, ui: true } },
    modifiers: {
      gridSnap: { tolerance: 0.05, frictionMul: 1.4, tremorSeconds: 2, tremorImpulse: 0.3, tremorPeriodTicks: 15 },
    },
  },
  {
    id: 'fernando', name: 'Fernando', role: 'dev-fe', title: 'O Velocista dos 120 Hz',
    flavor: 'Por dois segundos de magia, a lateral do pedestal vira atalho.',
    passive: { name: 'Toque Rápido', text: 'Menor intervalo entre movimentos e giros.', implemented: { sim: true, ui: true } },
    supreme: { name: 'z-index: 99999', text: 'Atravessa a lateral ou empurra o topo do rival.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Cumulative Layout Shift', text: 'Ao levar magia, a peca pula meio bloco.', implemented: { sim: true, ui: true } },
    modifiers: { inputCooldownMul: 0.7, layoutShift: 0.5 },
  },
  {
    id: 'samuel', name: 'Samuel', role: 'dev-be', title: 'O Tita do Quarkus',
    flavor: 'Os blocos que ficaram lembram onde estavam três segundos atrás. Os que caíram ficam fora da reprise.',
    passive: { name: 'Transacao ACID', text: 'Blocos na metade de baixo da meta pesam +35%.', implemented: { sim: true, ui: true } },
    supreme: { name: 'ROLLBACK', text: 'Repõe a pose de 3 s atrás dos blocos que restaram ou congela os comandos do alvo.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Terminal de Bolso', text: 'Controle em modo terminal JSON cinza.', implemented: { sim: true, ui: true } },
    modifiers: { lowMassMul: 1.35, lowMassBelowY: -1 /* -1 = metade da meta, resolvido na partida */, jsonTerminal: true },
  },
  {
    id: 'nelcael', name: 'Nelcael', role: 'dev-fs', title: 'O Canivete Suico Full-Stack',
    flavor: 'Entre uma coluna e outra, o vazio estava só esperando uma ponte.',
    passive: { name: 'Versatilidade', text: 'Base mais pesada, topo mais agil.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Hotfix em Producao', text: 'Ponte entre colunas ou CORS nos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Aproveita que Ja Ta Mexendo', text: 'A cada 6 pecas vem uma peca acoplada de 6 cubos.', implemented: { sim: true, ui: true } },
    modifiers: { megaPieceEvery: 12, lowMassMul: 1.2, lowMassBelowY: -1, highCooldownMul: 1 / 1.2 },
  },
  {
    id: 'rogerio', name: 'Rogerio', role: 'PM, SA', title: 'O Mestre do Caminho Critico',
    flavor: 'O laser risca uma linha no ar. A gravidade não assina o relatório.',
    passive: { name: 'Mitigacao de Risco', text: '1 escudo por partida anula a 1a magia dark recebida.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Cobranca de Status', text: 'Guia laser ou modal de Status Report nos rivais.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Atraso no Caminho Critico', text: 'Perdeu bloco: as 2 proximas pecas caem 25% mais rapido.', implemented: { sim: true, ui: true } },
    modifiers: { lostBlockPenaltyPieces: 2, lostBlockPenaltyFallMul: 1.25, shields: 1 },
  },
  {
    id: 'aurelio', name: 'Aurelio', role: 'BA, QA', title: 'O Cacador de Edge Cases',
    flavor: 'Um bloco gira depressa. O detetive já tem uma pista.',
    passive: { name: 'Raio-X de Qualidade', text: 'Destaca blocos que giram depressa nas torres.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Bug Critico na Vespera', text: 'Ativa o Quality Gate ou faz a próxima peça do alvo pousar com pouco atrito.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Suite de Regressao', text: 'Precisa de +1,5 s de estabilidade na chegada.', implemented: { sim: true, ui: true } },
    modifiers: { finishHoldExtraSeconds: 1.5, stressVision: { angularSpeed: 1.5, holdSeconds: 0.5 } },
  },
  {
    id: 'rafael', name: 'Rafael', role: 'Laçador da Arena', title: 'O Cowboy do Data Center',
    flavor: 'No quarto pouso, o laço firma o bloco da vez. Até o balanço entra no compasso.',
    passive: { name: 'Laco Certeiro', text: 'A cada 4 pousos, o laco firma o bloco por 1,5 s.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Rodeio no Rack', text: 'Doma a propria torre por 3 s ou laca a peca do rival pro meio.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Saudade do Help Desk', text: 'A cada 10 pousos, toca o telefone do suporte: comandos travados por 0,8 s.', implemented: { sim: true, ui: true } },
    modifiers: {
      lasso: { every: 4, seconds: 1.5, linearDamping: 2, angularDamping: 6 },
      helpDesk: { every: 10, seconds: 0.8 },
    },
  },
  {
    id: 'rose', name: 'Rose', role: 'designer, arquiteta', title: 'A Arquiteta da Torre Perfeita',
    flavor: 'A planta é do rival. O S é por conta da Rose.',
    passive: { name: 'Calculo Estrutural', text: 'Blocos pousados ganham +25% de atrito: a estrutura fica firme.', implemented: { sim: true, ui: true } },
    supreme: { name: 'Planta Aprovada', text: 'Blinda a obra com 1 escudo ou manda ao rival uma peca S fora do projeto.', implemented: { sim: true, ui: true } },
    deficiency: { name: 'Acabamento Impecavel', text: 'Capricha em cada detalhe: hard drop 30% mais lento.', implemented: { sim: true, ui: true } },
    modifiers: { landFrictionMul: 1.25, hardDropMul: 0.7 },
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
