/**
 * SSOT do elenco. Os numeros aqui sao lidos pela simulacao (sim.ts).
 * `implemented` diz a verdade: so fica true quando existe teste provando o efeito.
 */
export type CharacterId =
  | 'suleiman' | 'lauma' | 'emilson' | 'frederico' | 'pablo'
  | 'fernando' | 'samuel' | 'nelcael' | 'rogerio' | 'aurelio';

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
};

export interface Ability {
  name: string;
  text: string;
  implemented: boolean;
}

export interface Character {
  id: CharacterId;
  name: string;
  role: string;
  title: string;
  passive: Ability;
  supreme: Ability;
  deficiency: Ability;
  modifiers: Partial<Modifiers>;
}

export const ROSTER: readonly Character[] = [
  {
    id: 'suleiman', name: 'Suleiman', role: 'CEO', title: 'O Visionario do Escopo Infinito',
    passive: { name: 'Visao de Longo Prazo', text: 'Ve 3 pecas na fila; blocos nos primeiros 3 m pesam +15%.', implemented: true },
    supreme: { name: 'Pivot de Segunda de Manha', text: 'A proxima peca dos rivais vira um monolito estrela.', implemented: false },
    deficiency: { name: 'Precisava pra Ontem', text: 'Pecas descem 15% mais rapido.', implemented: true },
    modifiers: { previewCount: 3, lowMassMul: 1.15, lowMassBelowY: 3, fallSpeedMul: 1.15 },
  },
  {
    id: 'lauma', name: 'Lauma', role: 'Manager', title: 'A Maestrina do Alinhamento',
    passive: { name: 'Gestao de Crise', text: 'Torre inclinada > 12 graus ganha amortecimento por 2 s.', implemented: false },
    supreme: { name: 'Daily Surpresa', text: 'Solda os 3 ultimos blocos ou trava a rotacao dos 2 lideres.', implemented: false },
    deficiency: { name: 'Context Switching', text: 'Duas magias em < 8 s invertem esquerda/direita por 2 s.', implemented: false },
    modifiers: {},
  },
  {
    id: 'emilson', name: 'Emilson', role: 'ai-ops', title: 'O Domador de Enxames',
    passive: { name: 'Copiloto Heuristico', text: 'Mostra a sombra da melhor posicao.', implemented: false },
    supreme: { name: 'Orquestracao Swarm', text: 'Corrige 1 bloco torto ou falsifica a previa dos rivais.', implemented: false },
    deficiency: { name: 'HTTP 429 Rate Limit', text: 'Mais de 7 giros na mesma peca travam os comandos por 1,2 s.', implemented: true },
    modifiers: { rotationRateLimit: 7, rateLimitLockSeconds: 1.2 },
  },
  {
    id: 'frederico', name: 'Frederico', role: 'PO, SA', title: 'O Senhor do Backlog',
    passive: { name: 'Backlog Priorizado', text: '2 slots de Hold.', implemented: true },
    supreme: { name: 'Mudanca de Criterio de Aceite', text: 'Vira viga plana ou joga um NFR 2x2x2 no alvo.', implemented: false },
    deficiency: { name: 'Revisao de ADR', text: 'A cada 5 pecas, Hard Drop travado por 2 s.', implemented: false },
    modifiers: { holdSlots: 2 },
  },
  {
    id: 'pablo', name: 'Pablo', role: 'UX/UI', title: 'O Monge do Pixel-Perfect',
    passive: { name: 'Snap to Grid', text: 'Encaixe alinhado ganha +40% de atrito.', implemented: false },
    supreme: { name: 'Auto-Layout', text: 'Realinha 2 blocos ou tira o contraste dos rivais.', implemented: false },
    deficiency: { name: 'TOC de 1 Pixel', text: 'Encaixe torto faz a torre tremer por 2 s.', implemented: false },
    modifiers: {},
  },
  {
    id: 'fernando', name: 'Fernando', role: 'dev-fe', title: 'O Velocista dos 120 Hz',
    passive: { name: 'Zero Input Lag', text: 'Move e gira 30% mais rapido.', implemented: true },
    supreme: { name: 'z-index: 99999', text: 'Atravessa a lateral ou empurra o topo do rival.', implemented: false },
    deficiency: { name: 'Cumulative Layout Shift', text: 'Ao levar magia, a peca pula meio bloco.', implemented: false },
    modifiers: { inputCooldownMul: 0.7 },
  },
  {
    id: 'samuel', name: 'Samuel', role: 'dev-be', title: 'O Tita do Quarkus',
    passive: { name: 'Transacao ACID', text: 'Blocos na metade de baixo da meta pesam +35%.', implemented: true },
    supreme: { name: 'ROLLBACK', text: 'Volta a torre 3 s ou congela os rivais (GC).', implemented: false },
    deficiency: { name: 'Backend Nao Faz Telinha', text: 'Controle em modo terminal JSON cinza.', implemented: false },
    modifiers: { lowMassMul: 1.35, lowMassBelowY: -1 /* -1 = metade da meta, resolvido na partida */ },
  },
  {
    id: 'nelcael', name: 'Nelcael', role: 'dev-fs', title: 'O Canivete Suico Full-Stack',
    passive: { name: 'Versatilidade', text: 'Base mais pesada, topo mais agil.', implemented: false },
    supreme: { name: 'Hotfix em Producao', text: 'Ponte entre colunas ou CORS nos rivais.', implemented: false },
    deficiency: { name: 'Aproveita que Ja Ta Mexendo', text: 'A cada 6 pecas vem uma peca acoplada de 6 cubos.', implemented: true },
    modifiers: { megaPieceEvery: 6 },
  },
  {
    id: 'rogerio', name: 'Rogerio', role: 'PM, SA', title: 'O Mestre do Caminho Critico',
    passive: { name: 'Mitigacao de Risco', text: 'Ve a contagem da proxima armadilha + 1 escudo.', implemented: false },
    supreme: { name: 'Cobranca de Status', text: 'Guia laser ou modal de Status Report nos rivais.', implemented: false },
    deficiency: { name: 'Atraso no Caminho Critico', text: 'Perdeu bloco: as 2 proximas pecas caem 25% mais rapido.', implemented: true },
    modifiers: { lostBlockPenaltyPieces: 2, lostBlockPenaltyFallMul: 1.25 },
  },
  {
    id: 'aurelio', name: 'Aurelio', role: 'BA, QA', title: 'O Cacador de Edge Cases',
    passive: { name: 'Raio-X de Qualidade', text: 'Ve os blocos prestes a cair em todas as torres.', implemented: false },
    supreme: { name: 'Bug Critico na Vespera', text: 'Quality Gate ou bloco de gelatina no lider.', implemented: false },
    deficiency: { name: 'Suite de Regressao', text: 'Precisa de +1,5 s de estabilidade na chegada.', implemented: true },
    modifiers: { finishHoldExtraSeconds: 1.5 },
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
