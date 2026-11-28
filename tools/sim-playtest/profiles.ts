// Perfis de "gente" para o playtest simulado. NAO sao humanos: sao bots com tempo, ritmo e erro de gente.
// Numeros de partida: reacao humana a estimulo visual fica em 150..400 ms; polegar em tela de toque passa pouco de 8 toques/s.

export type SkillId = 'novice' | 'average' | 'strong';

export interface Profile {
  skill: SkillId;
  /** Reacao a peca nova, ms (min..max, com jitter do Rng). */
  reactMs: [number, number];
  /** Teto de toques por segundo (polegar). */
  tapsPerSec: number;
  /** Chance por peca de errar: giro errado, coluna ao lado ou soltar tarde. */
  misplay: number;
  /** Chance por peca de mirar sem pensar (coluna sorteada em vez do melhor encaixe). */
  sloppy: number;
  /** Atraso entre a carga ficar pronta e lancar, ms. */
  castMs: [number, number];
  /** Chance de ignorar a carga nesta vez (esqueceu, ficou olhando a TV). */
  castSkip: number;
  /** Chance por peca de ficar parado olhando a TV. */
  idle: number;
  idleMs: [number, number];
  /** Fracao de magias dark (atrapalhar) quando ha alvo. */
  darkShare: number;
}

export const PROFILES: Readonly<Record<SkillId, Profile>> = {
  novice: { skill: 'novice', reactMs: [280, 400], tapsPerSec: 4, misplay: 0.25, sloppy: 0.35, castMs: [1500, 4000], castSkip: 0.15, idle: 0.08, idleMs: [1000, 3000], darkShare: 0.5 },
  average: { skill: 'average', reactMs: [200, 330], tapsPerSec: 6, misplay: 0.12, sloppy: 0.12, castMs: [800, 2500], castSkip: 0.05, idle: 0.04, idleMs: [600, 2000], darkShare: 0.65 },
  strong: { skill: 'strong', reactMs: [150, 250], tapsPerSec: 8, misplay: 0.05, sloppy: 0, castMs: [400, 1200], castSkip: 0, idle: 0.01, idleMs: [400, 1000], darkShare: 0.75 },
};

/** Mistura de habilidade por numero de vagas: sala real tem de tudo. */
export function skillMix(seats: number): SkillId[] {
  const order: SkillId[] = ['average', 'novice', 'strong', 'average', 'novice', 'strong', 'average'];
  return order.slice(0, seats);
}
