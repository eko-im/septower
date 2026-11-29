/** SSOT de temas, dificuldades, episodios e modos. */
export type ThemeId = 'arcane' | 'vek';
export type DifficultyId = 'INTERN' | 'PLENO' | 'STAFF' | 'FRIDAY_18H';
export type ModeId = 'RACE' | 'SURVIVAL' | 'PUZZLE';
export type EpisodeId = 1 | 2 | 3 | 4;

export interface Difficulty {
  id: DifficultyId;
  /** true = 2.5D (z travado); false = plinto 3D real. */
  lockZ: boolean;
  rotationAxes: readonly ('x' | 'y' | 'z')[];
  fallSpeedMul: number;
  windMul: number;
  /** Economia de magia da RACE nesta dificuldade, por cima de MODES.RACE (corrida 3D dura ~40 s, nao ~13 s). */
  raceMagic?: Readonly<Pick<ModeRules, 'startCharges' | 'chargePerLand' | 'magicCooldownSeconds'>>;
}

// 3D: com a economia de 13 s da RACE o STAFF lancava 9 magias/jogador e perdia 38,9% dos blocos.
// 1 carga inicial + 8 pousos + recarga 10 s: 2,85 magias e perda 17,1% (STAFF ep. 1, 12 seeds).
const RACE_MAGIC_3D = { startCharges: 1, chargePerLand: 1, magicCooldownSeconds: 10 } as const;

export const DIFFICULTIES: Readonly<Record<DifficultyId, Difficulty>> = {
  INTERN: { id: 'INTERN', lockZ: true, rotationAxes: ['z'], fallSpeedMul: 0.8, windMul: 0.5 },
  PLENO: { id: 'PLENO', lockZ: true, rotationAxes: ['z'], fallSpeedMul: 1, windMul: 0.67 },
  STAFF: { id: 'STAFF', lockZ: false, rotationAxes: ['x', 'y', 'z'], fallSpeedMul: 1.1, windMul: 1.5, raceMagic: RACE_MAGIC_3D },
  FRIDAY_18H: { id: 'FRIDAY_18H', lockZ: false, rotationAxes: ['x', 'y', 'z'], fallSpeedMul: 1.3, windMul: 1.25, raceMagic: RACE_MAGIC_3D },
};

export interface Episode {
  id: EpisodeId;
  names: Readonly<Record<ThemeId, string>>;
  /** Forca lateral base (N por cubo exposto) ao longo de +x. */
  windForcePerCell: number;
  /** Multiplicador de atrito de todos os blocos pousados. */
  frictionMul: number;
}

export const EPISODES: Readonly<Record<EpisodeId, Episode>> = {
  1: { id: 1, names: { arcane: 'Vale dos Ventos', vek: 'Automacao Raiz Vector' }, windForcePerCell: 1.5, frictionMul: 1 },
  2: { id: 2, names: { arcane: 'Caldeira Vulcanica', vek: 'Guerra a Planilha Paralela' }, windForcePerCell: 0, frictionMul: 1 },
  3: { id: 3, names: { arcane: 'Cidadela Glacial', vek: 'Caos Operacional (Piso Molhado)' }, windForcePerCell: 0, frictionMul: 0.2 },
  4: { id: 4, names: { arcane: 'Vortice Astral', vek: 'Tempestade de Webhooks' }, windForcePerCell: 0.5, frictionMul: 1 },
};

/** Economia de magia (docs/0002 secao 3). */
export const MAGIC = {
  /** Pousos (sem os que caem no abismo) para ganhar 1 carga. */
  piecesPerCharge: 8,
  maxCharges: 1,
  /** Depois do uso, pousos nao contam por este tempo. */
  cooldownSeconds: 20,
} as const;

export interface ModeRules {
  id: ModeId;
  goalHeight: number;
  finishHoldSeconds: number;
  lives: number;
  /** Cargas de magia no inicio da partida (0..MAGIC.maxCharges). */
  startCharges: number;
  /** Quanto cada pouso soma ao progresso da carga (carga cheia = MAGIC.piecesPerCharge). */
  chargePerLand: number;
  /** Recarga depois do uso, em s; pousos nao contam neste tempo. */
  magicCooldownSeconds: number;
  /** Fim forcado da partida, em s: vence a torre mais alta. Infinity = sem limite. */
  timeLimitSeconds: number;
}

export const MODES: Readonly<Record<ModeId, ModeRules>> = {
  // RACE dura ~13 s: com 20 s de recarga cada jogador lancava ~1 magia (auditoria r4).
  // Vidas infinitas: sem limite a RACE de quem nao chega nunca acaba (auditoria 2 Q1: 0 de 48 em 120 s).
  RACE: { id: 'RACE', goalHeight: 12, finishHoldSeconds: 3, lives: Infinity, startCharges: 1, chargePerLand: 2, magicCooldownSeconds: 1, timeLimitSeconds: 180 },
  // SURVIVAL dura ~10-25 s por rodada: com a economia base eram 0,33-1 magia/jogador e ate 67% sem magia (r8).
  SURVIVAL: { id: 'SURVIVAL', goalHeight: Infinity, finishHoldSeconds: 0, lives: 3, startCharges: 1, chargePerLand: 2, magicCooldownSeconds: 1, timeLimitSeconds: Infinity },
  PUZZLE: { id: 'PUZZLE', goalHeight: Infinity, finishHoldSeconds: 0, lives: 1, startCharges: 0, chargePerLand: 1, magicCooldownSeconds: MAGIC.cooldownSeconds, timeLimitSeconds: Infinity },
};

